import { computed, ref } from "vue";
import type { Address } from "viem";

import { erc20Abi, vaultAbi, yieldSourceAbi } from "../abi";
import { sourceLabel, VAULTS } from "../config";
import { poolPlan } from "../config/pools";
import { readSourceApy } from "../lib/apy";
import { publicClient, withTimeout } from "../lib/clients";
import { errorMessage } from "../lib/errors";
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
      const [asset, total, paused, sourceList] = await withTimeout(
        Promise.all([
          publicClient.readContract({ address: item.address, abi: vaultAbi, functionName: "asset" }),
          publicClient.readContract({ address: item.address, abi: vaultAbi, functionName: "totalAssets" }),
          publicClient.readContract({ address: item.address, abi: vaultAbi, functionName: "depositsPaused" }),
          publicClient.readContract({ address: item.address, abi: vaultAbi, functionName: "sources" }),
        ]),
      );

      const [symbol, decimals, supply] = await Promise.all([
        publicClient.readContract({ address: asset, abi: erc20Abi, functionName: "symbol" }),
        publicClient.readContract({ address: asset, abi: erc20Abi, functionName: "decimals" }),
        publicClient.readContract({ address: item.address, abi: vaultAbi, functionName: "totalSupply" }),
      ]);

      // 页面统一用计划表的评估 APY；链上采样只在计划表里没有这个池子时兜底
      const planApyByLabel = new Map(poolPlan(item.key).map((entry) => [entry.label, entry.apyBps / 10_000]));
      const sources = (
        await Promise.all(
          sourceList.map(async (source) => {
            const [current, apy] = await Promise.all([
              publicClient.readContract({ address: source, abi: yieldSourceAbi, functionName: "totalAssets" }),
              readSourceApy(source).catch(() => ({ apy: null })),
            ]);
            const planned = planApyByLabel.get(sourceLabel(source));
            return { address: source, current, apy: planned ?? apy.apy };
          }),
        )
      );

      // 仓位：只读 share 余额，再按 totalAssets/totalSupply 换算，避免再拉一次重的 convertToAssets
      const userAssets = await readUserAssets(item.address, user, total, supply);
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

  async function readUserAssets(
    vault: Address,
    user: Address | undefined,
    totalAssets: bigint,
    totalSupply: bigint,
  ): Promise<bigint> {
    if (!user) return 0n;
    if (totalSupply === 0n) return 0n;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const shares = await publicClient.readContract({
          address: vault,
          abi: vaultAbi,
          functionName: "balanceOf",
          args: [user],
        });
        if (shares === 0n) return 0n;
        return (shares * totalAssets) / totalSupply;
      } catch {
        if (attempt === 1) return 0n;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    return 0n;
  }

  async function load(): Promise<void> {
    loading.value = true;
    error.value = "";
    const run = ++runId;
    const user = account.value;
    try {
      // 串行加载：每个 vault 已经会产生十几个请求，并行容易把公共 RPC 打满
      for (let index = 0; index < vaults.value.length; index += 1) {
        await loadOne(index, user, run);
      }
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
