import { ref, type Ref } from "vue";
import type { Address } from "viem";

import { cardAbi, cardEventAbi, erc20Abi, vaultEventAbi } from "../abi";
import { CARD_ADDRESS, VAULTS, tokenMeta, vaultMeta } from "../config";
import { archiveClient as publicClient, withTimeout } from "../lib/clients";
import { errorMessage } from "../lib/errors";
import { formatAmount, shortAddress } from "../lib/format";
import { at, batchRead } from "../lib/multicall";

export type HistoryKind = "deposit" | "withdraw" | "mint" | "claim";

export interface HistoryRecord {
  id: string;
  kind: HistoryKind;
  symbol: string;
  /** 多资产合并展示（如一笔交易领了 WETH + USDC） */
  label?: string;
  tokenId?: bigint;
  /** 一笔交易里领到的所有卡（全部领取时会一次扫多张） */
  tokenIds?: bigint[];
  amount: bigint;
  decimals: number;
  blockNumber: bigint;
  txHash: `0x${string}`;
  timestamp: number;
}

const LOOKBACK_BLOCKS = 10_000n;
const MAX_RECORDS = 100;
/** 同时向 RPC 发起的区块查询数（公共节点容易限流，不要开太大） */
const TIMESTAMP_BATCH = 16;

/** 区块号 → 出块时间（秒）。区块内时间恒定，进程内长期复用 */
const timestampCache = new Map<string, number>();

/**
 * 部分节点（Erigon 系及部分服务商）会在 `eth_getLogs` 的每条日志里直接返回
 * `blockTimestamp`，viem 会原样保留。有就不用再回查区块。
 */
function logTimestamp(log: { blockTimestamp?: bigint | null }): number {
  return log.blockTimestamp != null ? Number(log.blockTimestamp) : 0;
}

/**
 * 事件本身不带时间，只有 blockNumber。RPC 没给 blockTimestamp 时，
 * 再按区块号逐个 `getBlock` 补——只补缺的，全量分批，单条失败不影响整页。
 */
async function resolveBlockTimestamps(blockNumbers: bigint[]): Promise<void> {
  const missing = blockNumbers.filter((blockNumber) => !timestampCache.has(blockNumber.toString()));
  for (let i = 0; i < missing.length; i += TIMESTAMP_BATCH) {
    const batch = missing.slice(i, i + TIMESTAMP_BATCH);
    await Promise.all(
      batch.map(async (blockNumber) => {
        try {
          const block = await publicClient.getBlock({ blockNumber });
          timestampCache.set(blockNumber.toString(), Number(block.timestamp));
        } catch {
          // 读不到就保留缺失，界面显示「—」，不编造时间
        }
      }),
    );
  }
}

/** 从链上事件还原用户的存取与卡片记录 */
export function useHistory(account: Ref<Address | undefined>) {
  const records = ref<HistoryRecord[]>([]);
  const loading = ref(false);
  const error = ref("");
  /** 链上「现在」（最新区块时间戳，秒）：相对时间的基准，不能用墙钟 */
  const nowTs = ref(0);

  async function load(): Promise<void> {
    const user = account.value;
    if (!user) {
      records.value = [];
      return;
    }

    loading.value = true;
    error.value = "";
    try {
      await withTimeout(loadInner(user), 20_000);
    } catch (cause) {
      error.value = errorMessage(cause);
    } finally {
      loading.value = false;
    }
  }

  async function loadInner(user: Address): Promise<void> {
    const latestBlock = await publicClient.getBlock({ blockTag: "latest" });
    const latest = latestBlock.number;
    nowTs.value = Number(latestBlock.timestamp);
    const configured = import.meta.env.VITE_HISTORY_FROM_BLOCK;
    const fromBlock = configured
      ? BigInt(configured)
      : latest > LOOKBACK_BLOCKS
        ? latest - LOOKBACK_BLOCKS
        : 0n;

    const collected: HistoryRecord[] = [];

    /** 一个金库的两类事件（存取各一次 getLogs）；eventName 写字面量，保留 viem 的返回类型 */
    const vaultEvents = (vault: (typeof VAULTS)[number]) =>
      Promise.all([
        publicClient.getContractEvents({
          address: vault.address,
          abi: vaultEventAbi,
          eventName: "Deposit",
          args: { owner: user },
          fromBlock,
          toBlock: "latest",
        }),
        publicClient.getContractEvents({
          address: vault.address,
          abi: vaultEventAbi,
          eventName: "Withdraw",
          args: { owner: user },
          fromBlock,
          toBlock: "latest",
        }),
      ]);

    // 卡片的三个请求（铸造 / 领取 / 支付币种）与金库事件互不依赖，全部一起发。
    // 原来「金库 → 读 asset → 读 symbol/decimals → getLogs → 再看卡片」是串行的，要好几个往返。
    const cardPromise = CARD_ADDRESS
      ? Promise.all([
          publicClient.getContractEvents({
            address: CARD_ADDRESS,
            abi: cardEventAbi,
            eventName: "CardMinted",
            args: { to: user },
            fromBlock,
            toBlock: "latest",
          }),
          publicClient.getContractEvents({
            address: CARD_ADDRESS,
            abi: cardEventAbi,
            eventName: "Claimed",
            args: { owner: user },
            fromBlock,
            toBlock: "latest",
          }),
          // 卡的支付币种（用于把铸造价格换算成数量），和其它请求一起发
          publicClient.readContract({
            address: CARD_ADDRESS,
            abi: cardAbi,
            functionName: "paymentToken",
          }),
        ])
      : Promise.resolve(null);

    const [vaultLogs, cardLogs] = await Promise.all([
      Promise.all(VAULTS.map((vault) => vaultEvents(vault))),
      cardPromise,
    ]);

    // 币种符号/精度取本地配置（单资产金库，key 就是币种），不再每个金库读 3 次链上元数据
    vaultLogs.forEach(([deposits, withdrawals], index) => {
      const vault = VAULTS[index];
      if (!vault) return;
      const { symbol, decimals } = vaultMeta(vault.key);

      for (const log of deposits) {
        collected.push({
          id: `${log.transactionHash}-${log.logIndex}`,
          kind: "deposit",
          symbol,
          amount: log.args.assets ?? 0n,
          decimals,
          blockNumber: log.blockNumber ?? 0n,
          txHash: log.transactionHash,
          timestamp: logTimestamp(log),
        });
      }

      for (const log of withdrawals) {
        collected.push({
          id: `${log.transactionHash}-${log.logIndex}`,
          kind: "withdraw",
          symbol,
          amount: log.args.assets ?? 0n,
          decimals,
          blockNumber: log.blockNumber ?? 0n,
          txHash: log.transactionHash,
          timestamp: logTimestamp(log),
        });
      }
    });

    if (cardLogs) {
      const [mints, claims, paymentToken] = cardLogs;

      // 币种符号/精度优先查本地表（WETH / USDC），只有不认识的币才上链补一次
      const metaCache = new Map<string, { symbol: string; decimals: number }>();
      const metaOf = (token: Address) =>
        metaCache.get(token.toLowerCase()) ??
        tokenMeta(token) ?? { symbol: shortAddress(token), decimals: 18 };

      const unknown = [...new Set(claims.map((log) => (log.args.token as Address).toLowerCase()))].filter(
        (address) => !tokenMeta(address) && !metaCache.has(address),
      );
      if (unknown.length > 0) {
        const slots = await batchRead(
          unknown.flatMap((address) => [
            { address: address as Address, abi: erc20Abi, functionName: "symbol" as const },
            { address: address as Address, abi: erc20Abi, functionName: "decimals" as const },
          ]),
        );
        unknown.forEach((address, i) => {
          const symbol = at<string>(slots, i * 2);
          const decimals = at<number>(slots, i * 2 + 1);
          if (symbol !== null && decimals !== null) {
            metaCache.set(address, { symbol: String(symbol), decimals: Number(decimals) });
          }
        });
      }
      const payMeta = metaOf(paymentToken as Address);

      for (const log of mints) {
        collected.push({
          id: `${log.transactionHash}-${log.logIndex}`,
          kind: "mint",
          symbol: payMeta.symbol,
          tokenId: log.args.tokenId,
          amount: log.args.price ?? 0n,
          decimals: payMeta.decimals,
          blockNumber: log.blockNumber ?? 0n,
          txHash: log.transactionHash,
          timestamp: logTimestamp(log),
        });
      }

      // 一笔交易可能领了多张卡、多个资产：按 txHash 汇总成一条记录
      interface ClaimGroup {
        totals: Map<string, { amount: bigint; symbol: string; decimals: number }>;
        blockNumber: bigint;
        tokenIds: bigint[];
        timestamp: number;
      }
      const grouped = new Map<string, ClaimGroup>();

      for (const log of claims) {
        const token = (log.args.token ?? paymentToken) as Address;
        const meta = metaOf(token);
        const key = log.transactionHash;
        const entry: ClaimGroup = grouped.get(key) ?? {
          totals: new Map(),
          blockNumber: log.blockNumber ?? 0n,
          tokenIds: [],
          timestamp: logTimestamp(log),
        };

        const tokenKey = token.toLowerCase();
        const prev = entry.totals.get(tokenKey) ?? { amount: 0n, symbol: meta.symbol, decimals: meta.decimals };
        prev.amount += log.args.amount ?? 0n;
        entry.totals.set(tokenKey, prev);

        if (log.args.tokenId !== undefined && !entry.tokenIds.includes(log.args.tokenId)) {
          entry.tokenIds.push(log.args.tokenId);
        }
        grouped.set(key, entry);
      }

      for (const [txHash, entry] of grouped) {
        entry.tokenIds.sort((a, b) => (a === b ? 0 : a < b ? -1 : 1));
        collected.push({
          id: txHash,
          kind: "claim",
          symbol: "",
          label: [...entry.totals.values()]
            .map((total) => `${formatAmount(total.amount, total.decimals, 6)} ${total.symbol}`)
            .join(" + "),
          tokenIds: entry.tokenIds,
          amount: 0n,
          decimals: 0,
          blockNumber: entry.blockNumber,
          txHash: txHash as `0x${string}`,
          timestamp: entry.timestamp,
        });
      }
    }

    collected.sort((a, b) => (a.blockNumber === b.blockNumber ? 0 : a.blockNumber > b.blockNumber ? -1 : 1));
    const top = collected.slice(0, MAX_RECORDS);

    // 日志已经带了时间的先入缓存，同区块的其它记录直接复用
    for (const record of top) {
      if (record.timestamp) timestampCache.set(record.blockNumber.toString(), record.timestamp);
    }

    // 只对 RPC 没给 blockTimestamp 的区块回查（且全部补齐，不截断）
    const unresolved = [...new Set(top.filter((record) => !record.timestamp).map((record) => record.blockNumber.toString()))].map(
      (value) => BigInt(value),
    );
    await resolveBlockTimestamps(unresolved);

    for (const record of top) {
      if (!record.timestamp) {
        record.timestamp = timestampCache.get(record.blockNumber.toString()) ?? 0;
      }
    }
    records.value = top;
  }

  return { records, loading, error, nowTs, load };
}
