import { computed, ref, type Ref } from "vue";
import { parseAbi, type Address } from "viem";

import { erc20Abi, registryAbi, vaultAbi, yieldSourceAbi } from "../abi";
import { sourceApyBps, sourceLabel, vaultKey } from "../config";
import { poolPlan, type PoolPlanEntry } from "../config/pools";
import type { ApyKind } from "../lib/apy";
import { errorMessage } from "../lib/errors";
import { addrAt, at, batchRead, bigAt, boolAt } from "../lib/multicall";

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
 *
 * 注意：这里全部走 multicall——候选 getter 不存在时让那一格失败就好，
 * 不再一个接口一个接口地试（一个适配器原来要 6~7 个 RPC）。
 */
async function probeDepositRooms(adapters: Address[]): Promise<(bigint | null)[]> {
  if (adapters.length === 0) return [];

  const probes = await batchRead(
    adapters.flatMap((adapter) => [
      { address: adapter, abi: CAP_PROBE_ABI, functionName: "comet" as const },
      { address: adapter, abi: CAP_PROBE_ABI, functionName: "target" as const },
      { address: adapter, abi: CAP_PROBE_ABI, functionName: "pool" as const },
      { address: adapter, abi: CAP_PROBE_ABI, functionName: "cToken" as const },
    ]),
  );

  const upstreams = adapters.map((_, i) => {
    for (let k = 0; k < 4; k += 1) {
      const value = addrAt(probes, i * 4 + k);
      if (value && value.toLowerCase() !== ZERO) return value;
    }
    return null;
  });

  const rooms: (bigint | null)[] = adapters.map(() => null);
  const targets = upstreams
    .map((upstream, index) => ({ upstream, index }))
    .filter((item): item is { upstream: Address; index: number } => item.upstream !== null);
  if (targets.length === 0) return rooms;

  const caps = await batchRead(
    targets.flatMap(({ upstream, index }) => [
      { address: upstream, abi: CAP_PROBE_ABI, functionName: "supplyCap" as const },
      { address: upstream, abi: CAP_PROBE_ABI, functionName: "totalSupply" as const },
      { address: upstream, abi: CAP_PROBE_ABI, functionName: "maxDeposit" as const, args: [adapters[index] as Address] },
    ]),
  );

  targets.forEach(({ index }, slot) => {
    const cap = at<bigint>(caps, slot * 3);
    const allocated = at<bigint>(caps, slot * 3 + 1);
    const room = at<bigint>(caps, slot * 3 + 2);

    // Compound V3：supplyCap 为 0 表示不设上限
    if (cap !== null && allocated !== null) {
      rooms[index] = cap === 0n ? null : cap > allocated ? cap - allocated : 0n;
      return;
    }
    if (room !== null) rooms[index] = room === UINT256_MAX ? null : room;
  });

  return rooms;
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
      // 第 1 轮：金库自身字段（6 个读 → 1 次 RPC）
      const head = await batchRead([
        { address, abi: vaultAbi, functionName: "asset" },
        { address, abi: vaultAbi, functionName: "totalAssets" },
        { address, abi: vaultAbi, functionName: "accountedAssets" },
        { address, abi: vaultAbi, functionName: "sources" },
        { address, abi: vaultAbi, functionName: "registry" },
        { address, abi: vaultAbi, functionName: "depositsPaused" },
      ]);

      const assetAddress = addrAt(head, 0);
      if (!assetAddress) throw new Error("读取 asset() 失败");
      const total = bigAt(head, 1);
      const accountedAssets = bigAt(head, 2);
      const sourceList = at<Address[]>(head, 3) ?? [];
      const registry = addrAt(head, 4);
      const paused = boolAt(head, 5);

      // 第 2 轮：资产符号/精度/金库余额 + 每个收益源的（规模 / 可提 / 上限 / 仅退出）
      const body = await batchRead([
        { address: assetAddress, abi: erc20Abi, functionName: "symbol" },
        { address: assetAddress, abi: erc20Abi, functionName: "decimals" },
        { address: assetAddress, abi: erc20Abi, functionName: "balanceOf", args: [address] },
        ...sourceList.flatMap((source) => [
          { address: source, abi: yieldSourceAbi, functionName: "totalAssets" as const },
          { address: source, abi: yieldSourceAbi, functionName: "maxWithdraw" as const },
          ...(registry
            ? [
                { address: registry, abi: registryAbi, functionName: "capOf" as const, args: [address, source] },
                { address: registry, abi: registryAbi, functionName: "isExitOnly" as const, args: [address, source] },
              ]
            : []),
        ]),
      ]);

      const stride = registry ? 4 : 2;
      const rooms = await probeDepositRooms(sourceList).catch(() => sourceList.map(() => null));
      const planApyByLabel = new Map(poolPlan(vaultKey(address)).map((entry) => [entry.label, entry.apyBps / 10_000]));

      const rows: SourceRow[] = sourceList.map((source, index) => {
        const base = 3 + index * stride;
        // 本地配置的年化优先（链上量不出来的来源，如 wstETH），否则取计划表口径
        const bps = sourceApyBps(source);
        return {
          address: source,
          current: bigAt(body, base),
          maxWithdraw: bigAt(body, base + 1),
          cap: registry ? bigAt(body, base + 2) : 0n,
          exitOnly: registry ? boolAt(body, base + 3) : false,
          apyKind: "unknown" as ApyKind,
          apy: bps !== undefined ? bps / 10_000 : planApyByLabel.get(sourceLabel(source)) ?? null,
          apyPending: false,
          depositRoom: rooms[index] ?? null,
        };
      });

      asset.value = assetAddress;
      symbol.value = at<string>(body, 0) ?? "";
      decimals.value = at<number>(body, 1) ?? 18;
      totalAssets.value = total;
      accounted.value = accountedAssets;
      idle.value = bigAt(body, 2);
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
