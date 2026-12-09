import { computed, ref } from "vue";
import type { Address } from "viem";

import { erc20Abi, vaultAbi, yieldSourceAbi } from "../abi";
import { sourceApyBps, sourceLabel, VAULTS } from "../config";
import { poolPlan } from "../config/pools";
import { errorMessage } from "../lib/errors";
import { addrAt, at, batchRead, bigAt, boolAt } from "../lib/multicall";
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
 * 首页用的组合视图：一次把各 vault 的规模、年化、收益源和「我的仓位」读出来。
 */
export function usePortfolio() {
  const { account } = useWallet();
  const vaults = ref<PortfolioVault[]>(
    VAULTS.map((vault) => ({
      key: vault.key,
      label: vault.label,
      address: vault.address as Address,
      symbol: "",
      decimals: 18,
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

  async function loadOne(index: number, user: Address | undefined, run: number): Promise<void> {
    const item = vaults.value[index];
    if (!item) return;

    try {
      const vault = item.address;

      // 第一轮：金库自身的 5 个字段，合成一次 RPC
      const head = await batchRead([
        { address: vault, abi: vaultAbi, functionName: "asset" },
        { address: vault, abi: vaultAbi, functionName: "totalAssets" },
        { address: vault, abi: vaultAbi, functionName: "depositsPaused" },
        { address: vault, abi: vaultAbi, functionName: "sources" },
        { address: vault, abi: vaultAbi, functionName: "totalSupply" },
      ]);

      const asset = addrAt(head, 0);
      if (!asset) throw new Error("读取 asset() 失败");
      const total = bigAt(head, 1);
      const paused = boolAt(head, 2);
      const sourceList = at<Address[]>(head, 3) ?? [];
      const supply = bigAt(head, 4);

      // 第二轮：资产符号/精度 + 每个收益源的规模 + 我的份额，同样一次 RPC
      const tail = await batchRead([
        { address: asset, abi: erc20Abi, functionName: "symbol" },
        { address: asset, abi: erc20Abi, functionName: "decimals" },
        ...sourceList.map((source) => ({ address: source, abi: yieldSourceAbi, functionName: "totalAssets" })),
        ...(user ? [{ address: vault, abi: vaultAbi, functionName: "balanceOf" as const, args: [user] }] : []),
      ]);

      const symbol = at<string>(tail, 0) ?? "";
      const decimals = at<number>(tail, 1) ?? 18;

      // 年化直接取计划表口径（和「池子」页一致），不再为每个收益源额外采样利率
      const planApyByLabel = new Map(poolPlan(item.key).map((entry) => [entry.label, entry.apyBps / 10_000]));
      const sources: PortfolioSource[] = sourceList.map((source, i) => ({
        address: source,
        current: bigAt(tail, 2 + i),
        apy: sourceApyBps(source) ?? planApyByLabel.get(sourceLabel(source)) ?? null,
      }));

      // 仓位：只读 share 余额，再按 totalAssets/totalSupply 换算，避免再拉一次重的 convertToAssets
      const shares = user ? bigAt(tail, 2 + sourceList.length) : 0n;
      const userAssets = shares === 0n || supply === 0n ? 0n : (shares * total) / supply;

      if (run !== runId) return; // 已有更新的一轮，丢弃这次结果

      // 权重用链上实情，APY 已按计划表回填，和「池子」页保持一致
      let weighted = 0;
      let deployed = 0n;
      for (const source of sources) {
        if (source.current === 0n || source.apy === null) continue;
        weighted += source.apy * Number(source.current);
        deployed += source.current;
      }

      vaults.value[index] = {
        ...item,
        symbol,
        decimals,
        totalAssets: total,
        userAssets,
        blendedApy: deployed > 0n && total > 0n ? weighted / Number(total) : plannedApy(item.key),
        sources,
        depositsPaused: paused,
        loading: false,
        error: "",
      };
    } catch (cause) {
      if (run !== runId) return;
      vaults.value[index] = { ...item, loading: false, error: errorMessage(cause) };
    }
  }

  async function load(): Promise<void> {
    loading.value = true;
    error.value = "";
    const run = ++runId;
    const user = account.value;
    try {
      // 两个金库并行：每个只剩 2 次 RPC，不会再把公共节点打满
      await Promise.all(vaults.value.map((_, index) => loadOne(index, user, run)));
    } catch (cause) {
      if (run === runId) error.value = errorMessage(cause);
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
