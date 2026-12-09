import { computed, ref } from "vue";
import type { Address, ContractFunctionParameters } from "viem";

import { vaultAbi, yieldSourceAbi } from "../abi";
import { VAULTS, sourceApyBps, sourceLabel, vaultMeta, vaultSourceAddresses } from "../config";
import { poolPlan } from "../config/pools";
import { errorMessage } from "../lib/errors";
import { at, batchRead, bigAt, boolAt } from "../lib/multicall";
import { useWallet } from "./useWallet";

export interface PortfolioSource {
  address: Address;
  current: bigint;
  apy: number | null;
}

export interface PortfolioVault {
  key: string;
  label: string;
  address: Address;
  symbol: string;
  decimals: number;
  totalAssets: bigint;
  userAssets: bigint;
  /** 按当前分配加权的综合年化（闲置计 0） */
  blendedApy: number | null;
  sources: PortfolioSource[];
  depositsPaused: boolean;
  loading: boolean;
  error: string;
}

export interface AssetHolding {
  symbol: string;
  decimals: number;
  amount: bigint;
}

/**
 * 评估组合年化：计划表里的池子按风险权重加权。
 * 没有真实持仓时用它顶上——池子和配比是上线前就定好的，不该因为没存款就一片空白。
 */
function plannedApy(vaultKey: string): number | null {
  let weight = 0;
  let sum = 0;
  for (const entry of poolPlan(vaultKey)) {
    weight += entry.riskBps;
    sum += (entry.apyBps / 10_000) * entry.riskBps;
  }
  return weight === 0 ? null : sum / weight;
}

/**
 * 首页用的组合视图。
 *
 * 只发**两次** multicall，而且并行：
 *   ① 协议侧：每个金库的总资产 / 是否暂停 + 每个收益源的余额
 *   ② 用户侧：我的份额余额 + 总份额（用来把我那份换算成本金数量）
 *
 * 两次之间没有依赖（收益源地址来自静态映射，不看 `sources()` 的返回），所以能同时发出。
 */
export function usePortfolio() {
  const { account } = useWallet();
  const vaults = ref<PortfolioVault[]>(
    VAULTS.map((vault) => ({
      key: vault.key,
      label: vault.label,
      address: vault.address,
      symbol: vaultMeta(vault.key).symbol,
      decimals: vaultMeta(vault.key).decimals,
      totalAssets: 0n,
      userAssets: 0n,
      blendedApy: null,
      sources: [],
      depositsPaused: false,
      loading: true,
      error: "",
    })),
  );
  const loading = ref(false);
  const error = ref("");
  /** 每次 load 自增；旧一轮的结果不能覆盖新一轮（钱包连接前后会各跑一次） */
  let runId = 0;

  /** 收益源地址：优先用静态映射；没配标签的开发环境退回读一次 sources() */
  async function resolveSources(): Promise<Address[][]> {
    const lists = VAULTS.map((vault) => vaultSourceAddresses(vault.key));
    const missing = VAULTS.filter((_, index) => lists[index]?.length === 0);
    if (missing.length === 0) return lists;

    const slots = await batchRead(
      missing.map((vault) => ({ address: vault.address, abi: vaultAbi, functionName: "sources" as const })),
    );
    missing.forEach((vault, i) => {
      lists[VAULTS.indexOf(vault)] = at<Address[]>(slots, i) ?? [];
    });
    return lists;
  }

  async function load(): Promise<void> {
    loading.value = true;
    error.value = "";
    const run = ++runId;
    const user = account.value;

    try {
      const lists = await resolveSources();

      // ① 协议侧
      const protocolCalls: ContractFunctionParameters[] = [];
      const head: number[] = [];
      const sourceHead: number[][] = [];
      VAULTS.forEach((vault, i) => {
        head.push(protocolCalls.length);
        protocolCalls.push(
          { address: vault.address, abi: vaultAbi, functionName: "totalAssets" },
          { address: vault.address, abi: vaultAbi, functionName: "depositsPaused" },
        );
        const heads: number[] = [];
        for (const source of lists[i] ?? []) {
          heads.push(protocolCalls.length);
          protocolCalls.push({ address: source, abi: yieldSourceAbi, functionName: "totalAssets" });
        }
        sourceHead.push(heads);
      });

      // ② 用户侧（没连钱包就不发）
      const userCalls: ContractFunctionParameters[] = user
        ? VAULTS.flatMap((vault) => [
            { address: vault.address, abi: vaultAbi, functionName: "balanceOf" as const, args: [user] },
            { address: vault.address, abi: vaultAbi, functionName: "totalSupply" as const },
          ])
        : [];

      const [protocol, mine] = await Promise.all([batchRead(protocolCalls), batchRead(userCalls)]);
      if (run !== runId) return;

      vaults.value = VAULTS.map((vault, i) => {
        const meta = vaultMeta(vault.key);
        const total = bigAt(protocol, head[i] ?? 0);
        const paused = boolAt(protocol, (head[i] ?? 0) + 1);

        // 年化直接取计划表口径（和「池子」页一致），不再为每个收益源额外采样利率
        const planApyByLabel = new Map(poolPlan(vault.key).map((entry) => [entry.label, entry.apyBps / 10_000]));
        const sources: PortfolioSource[] = (lists[i] ?? []).map((source, k) => ({
          address: source,
          current: bigAt(protocol, sourceHead[i]?.[k] ?? 0),
          apy: sourceApyBps(source) ?? planApyByLabel.get(sourceLabel(source)) ?? null,
        }));

        // 我的仓位：只读 share 余额，再按 totalAssets/totalSupply 换算，避免再拉一次重的 convertToAssets
        const shares = user ? bigAt(mine, i * 2) : 0n;
        const supply = user ? bigAt(mine, i * 2 + 1) : 0n;
        const userAssets = shares === 0n || supply === 0n ? 0n : (shares * total) / supply;

        let weighted = 0;
        let deployed = 0n;
        for (const source of sources) {
          if (source.current === 0n || source.apy === null) continue;
          weighted += source.apy * Number(source.current);
          deployed += source.current;
        }

        return {
          key: vault.key,
          label: vault.label,
          address: vault.address,
          symbol: meta.symbol,
          decimals: meta.decimals,
          totalAssets: total,
          userAssets,
          blendedApy: deployed > 0n && total > 0n ? weighted / Number(total) : plannedApy(vault.key),
          sources,
          depositsPaused: paused,
          loading: false,
          error: "",
        };
      });
    } catch (cause) {
      if (run !== runId) return;
      error.value = errorMessage(cause);
      vaults.value = vaults.value.map((item) => ({ ...item, loading: false, error: errorMessage(cause) }));
    } finally {
      if (run === runId) loading.value = false;
    }
  }

  /** 按币种汇总「我的仓位」 */
  const holdings = computed<AssetHolding[]>(() => {
    const bySymbol = new Map<string, AssetHolding>();
    for (const vault of vaults.value) {
      if (!vault.symbol || vault.userAssets === 0n) continue;
      const existing = bySymbol.get(vault.symbol);
      if (existing) existing.amount += vault.userAssets;
      else bySymbol.set(vault.symbol, { symbol: vault.symbol, decimals: vault.decimals, amount: vault.userAssets });
    }
    return [...bySymbol.values()];
  });

  const hasPosition = computed(() => holdings.value.length > 0);

  return { vaults, holdings, hasPosition, loading, error, load };
}
