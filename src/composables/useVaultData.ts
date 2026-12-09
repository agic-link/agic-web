import { computed, ref, type Ref } from "vue";
import { parseAbi, type Address } from "viem";

import { erc20Abi, registryAbi, vaultAbi, yieldSourceAbi } from "../abi";
import { sourceApyBps, sourceLabel, vaultKey } from "../config";
import { poolPlan, type PoolPlanEntry } from "../config/pools";
import { readSourceApy, type ApyKind } from "../lib/apy";
import { publicClient, withTimeout } from "../lib/clients";
import { errorMessage } from "../lib/errors";

export interface SourceRow {
  address: Address;
  current: bigint;
  maxWithdraw: bigint;
  cap: bigint;
  exitOnly: boolean;
  apyKind: ApyKind;
  /** 年化收益率（小数），null 表示算不出来 */
  apy: number | null;
  /** ERC-4626 需要两次采样，暂无估值 */
  apyPending: boolean;
  /** 上游还能承接多少资产；null 表示读不到（不做限制） */
  depositRoom: bigint | null;
}

/** 计划表里的一行：评估值 + 链上实情（live=false 表示这个池子还没接上链） */
export interface PlanRow {
  label: string;
  apyBps: number;
  riskBps: number;
  collateral: string;
  current: bigint;
  exitOnly: boolean;
  depositRoom: bigint | null;
  live: boolean;
}

const CAP_PROBE_ABI = parseAbi([  "function comet() view returns (address)",
  "function target() view returns (address)",
  "function pool() view returns (address)",
  "function cToken() view returns (address)",
  "function supplyCap() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function maxDeposit(address receiver) view returns (uint256)",
]);

const UINT256_MAX = (1n << 256n) - 1n;
const ZERO = "0x0000000000000000000000000000000000000000";

/**
 * 上游还能存多少。先找适配器暴露的上游地址，再读 Compound V3 的 supplyCap
 * 或 ERC-4626 的 maxDeposit；两边都读不到（例如 Aave）返回 null = 不做限制。
 */
export async function probeDepositRoom(adapter: Address): Promise<bigint | null> {
  let upstream: Address | undefined;
  for (const functionName of ["comet", "target", "pool", "cToken"] as const) {
    try {
      upstream = (await publicClient.readContract({
        address: adapter,
        abi: CAP_PROBE_ABI,
        functionName,
      })) as Address;
      break;
    } catch {
      /* 不是这种适配器，继续试下一个 */
    }
  }
  if (!upstream || upstream.toLowerCase() === ZERO) return null;

  // Compound V3：supplyCap 为 0 表示不设上限
  try {
    const [cap, total] = await Promise.all([
      publicClient.readContract({ address: upstream, abi: CAP_PROBE_ABI, functionName: "supplyCap" }),
      publicClient.readContract({ address: upstream, abi: CAP_PROBE_ABI, functionName: "totalSupply" }),
    ]);
    if (cap === 0n) return null;
    return cap > total ? cap - total : 0n;
  } catch {
    /* 不是 Comet */
  }

  try {
    const room = await publicClient.readContract({
      address: upstream,
      abi: CAP_PROBE_ABI,
      functionName: "maxDeposit",
      args: [adapter],
    });
    return room === UINT256_MAX ? null : room;
  } catch {
    return null;
  }
}

export interface VaultDataOptions {  /**
   * 链上看不出收益的金库（如 wstETH 只靠汇率升值）用它展示年化（bps）。
   * 传入后直接覆盖按池子加权的计算。
   */
  apyOverrideBps?: number;
}

export function useVaultData(vault: Ref<Address | undefined>, options: VaultDataOptions = {}) {
  const asset = ref<Address>();
  const symbol = ref("");
  const decimals = ref(18);
  const totalAssets = ref(0n);
  const idle = ref(0n);
  const accounted = ref(0n);
  const depositsPaused = ref(false);
  const sources = ref<SourceRow[]>([]);
  const loading = ref(false);
  const error = ref("");

  /** 固定池子计划表 × 链上实际状态：没存款时 current 全 0，但行照样展示 */
  const planRows = computed<PlanRow[]>(() => {
    const entries = poolPlan(vaultKey(vault.value));
    if (entries.length === 0) return [];
    const byLabel = new Map<string, SourceRow>();
    for (const row of sources.value) byLabel.set(sourceLabel(row.address), row);
    return entries.map((entry: PoolPlanEntry) => {
      const live = byLabel.get(entry.label);
      return {
        label: entry.label,
        apyBps: entry.apyBps,
        riskBps: entry.riskBps,
        collateral: entry.collateral,
        current: live?.current ?? 0n,
        exitOnly: live?.exitOnly ?? false,
        depositRoom: live?.depositRoom ?? null,
        live: live !== undefined,
      };
    });
  });

  /** 评估组合年化：按风险权重加权。真正的加权只在有钱的时候算，空仓时用它兜底 */
  const planApy = computed<number | null>(() => {
    let weight = 0;
    let sum = 0;
    for (const row of planRows.value) {
      weight += row.riskBps;
      sum += (row.apyBps / 10_000) * row.riskBps;
    }
    return weight === 0 ? null : sum / weight;
  });

  const blendedApy = computed<number | null>(() => {
    if (options.apyOverrideBps !== undefined) return options.apyOverrideBps / 10_000;

    const rows = planRows.value;
    if (rows.length === 0) return null;

    // 分母用总资产，闲置部分按 0 收益计；权重取链上实情，APY 取计划表，保证和表里一致
    const total = totalAssets.value;
    if (total === 0n) return planApy.value;

    let weighted = 0;
    let deployed = 0n;
    for (const row of rows) {
      if (row.current === 0n) continue;
      weighted += (row.apyBps / 10_000) * Number(row.current);
      deployed += row.current;
    }

    return deployed === 0n ? planApy.value : weighted / Number(total);
  });

  async function load(): Promise<void> {
    const address = vault.value;
    if (!address) {
      error.value = "vault 地址未配置";
      return;
    }

    loading.value = true;
    error.value = "";
    try {
      const [assetAddress, total, accountedAssets, sourceList, registry, paused] = await withTimeout(
        Promise.all([
          publicClient.readContract({ address, abi: vaultAbi, functionName: "asset" }),
          publicClient.readContract({ address, abi: vaultAbi, functionName: "totalAssets" }),
          publicClient.readContract({ address, abi: vaultAbi, functionName: "accountedAssets" }),
          publicClient.readContract({ address, abi: vaultAbi, functionName: "sources" }),
          publicClient.readContract({ address, abi: vaultAbi, functionName: "registry" }),
          publicClient.readContract({ address, abi: vaultAbi, functionName: "depositsPaused" }),
        ]),
      );

      const [assetSymbol, assetDecimals, idleBalance] = await Promise.all([
        publicClient.readContract({ address: assetAddress, abi: erc20Abi, functionName: "symbol" }),
        publicClient.readContract({ address: assetAddress, abi: erc20Abi, functionName: "decimals" }),
        publicClient.readContract({
          address: assetAddress,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [address],
        }),
      ]);

      const rows = (
        await Promise.all(
          sourceList.map(async (source) => {
            const [current, maxWithdraw, cap, exitOnly, apy, depositRoom] = await Promise.all([
              publicClient.readContract({ address: source, abi: yieldSourceAbi, functionName: "totalAssets" }),
              publicClient.readContract({ address: source, abi: yieldSourceAbi, functionName: "maxWithdraw" }),
              publicClient.readContract({
                address: registry,
                abi: registryAbi,
                functionName: "capOf",
                args: [address, source],
              }),
              publicClient.readContract({
                address: registry,
                abi: registryAbi,
                functionName: "isExitOnly",
                args: [address, source],
              }),
              readSourceApy(source).catch(() => ({ kind: "unknown" as ApyKind, apy: null, pending: false })),
              probeDepositRoom(source).catch(() => null),
            ]);
            return {
              address: source,
              current,
              maxWithdraw,
              cap,
              exitOnly,
              apyKind: apy.kind,
              apy: apy.apy,
              apyPending: apy.pending ?? false,
              depositRoom,
            };
          }),
        )
      ).map((row) => {
        // 本地配置的年化优先（链上量不出来的来源，如 wstETH）
        const bps = sourceApyBps(row.address);
        return bps === undefined ? row : { ...row, apy: bps / 10_000, apyPending: false };
      });

      asset.value = assetAddress;
      symbol.value = assetSymbol;
      decimals.value = assetDecimals;
      totalAssets.value = total;
      accounted.value = accountedAssets;
      idle.value = idleBalance;
      depositsPaused.value = paused;
      sources.value = rows;
    } catch (cause) {
      error.value = errorMessage(cause);
    } finally {
      loading.value = false;
    }
  }

  return {
    asset,
    symbol,
    decimals,
    totalAssets,
    idle,
    accounted,
    depositsPaused,
    sources,
    /** 固定的资金分配计划表（与有没有存款无关） */
    planRows,
    /** 按风险权重加权的评估年化 */
    planApy,
    /** 综合年化：有持仓时按实际分配加权（闲置按 0 计），空仓时回退到评估值 */
    blendedApy,
    loading,
    error,
    load,
  };
}
