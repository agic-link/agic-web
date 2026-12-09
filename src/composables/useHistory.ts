import { ref, type Ref } from "vue";
import type { Address } from "viem";

import { cardAbi, cardEventAbi, erc20Abi, vaultAbi, vaultEventAbi } from "../abi";
import { CARD_ADDRESS, VAULTS } from "../config";
import { archiveClient as publicClient, withTimeout } from "../lib/clients";
import { errorMessage } from "../lib/errors";
import { formatAmount } from "../lib/format";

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
    const latest = await publicClient.getBlockNumber();
    const configured = import.meta.env.VITE_HISTORY_FROM_BLOCK;
    const fromBlock = configured
      ? BigInt(configured)
      : latest > LOOKBACK_BLOCKS
        ? latest - LOOKBACK_BLOCKS
        : 0n;

    const collected: HistoryRecord[] = [];

    for (const vault of VAULTS) {
      const asset = await publicClient.readContract({
        address: vault.address,
        abi: vaultAbi,
        functionName: "asset",
      });
      const [symbol, decimals] = await Promise.all([
        publicClient.readContract({ address: asset, abi: erc20Abi, functionName: "symbol" }),
        publicClient.readContract({ address: asset, abi: erc20Abi, functionName: "decimals" }),
      ]);

      const [deposits, withdrawals] = await Promise.all([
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
    }

    if (CARD_ADDRESS) {
      const paymentToken = await publicClient.readContract({
        address: CARD_ADDRESS,
        abi: cardAbi,
        functionName: "paymentToken",
      });
      const [symbol, decimals] = await Promise.all([
        publicClient.readContract({ address: paymentToken, abi: erc20Abi, functionName: "symbol" }),
        publicClient.readContract({ address: paymentToken, abi: erc20Abi, functionName: "decimals" }),
      ]);

      const cache = new Map<string, { symbol: string; decimals: number }>();
      cache.set(paymentToken.toLowerCase(), { symbol, decimals });
      async function tokenMeta(token: Address): Promise<{ symbol: string; decimals: number }> {
        const key = token.toLowerCase();
        const hit = cache.get(key);
        if (hit) return hit;
        const [sym, dec] = await Promise.all([
          publicClient.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
          publicClient.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
        ]);
        const meta = { symbol: sym, decimals: Number(dec) };
        cache.set(key, meta);
        return meta;
      }

      const [mints, claims] = await Promise.all([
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
      ]);

      for (const log of mints) {
        collected.push({
          id: `${log.transactionHash}-${log.logIndex}`,
          kind: "mint",
          symbol,
          tokenId: log.args.tokenId,
          amount: log.args.price ?? 0n,
          decimals,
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
        const meta = await tokenMeta(token);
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

  return { records, loading, error, load };
}
