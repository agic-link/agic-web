import type { Address } from "viem";

import { aavePoolAbi, adapterKindAbi, cometAbi, cTokenAbi, erc4626Abi } from "../abi";
import { publicClient } from "./clients";

const SECONDS_PER_YEAR = 31_536_000;
/** Base 2 秒出块；Compound V2 的 supplyRatePerBlock 需要它换算年化 */
const BLOCKS_PER_YEAR = SECONDS_PER_YEAR / 2;

/** ERC-4626 没有利率视图，用份额价的两次采样值估算 */
const MIN_SAMPLE_WINDOW = 900; // 15 分钟，太短的差值是噪声
const MAX_SAMPLE_WINDOW = 6 * 3600; // 6 小时后刷新基准，避免长期漂移
const SNAPSHOT_PREFIX = "agic.apy.price.";
/** 估算窗口：24 小时前的份额价对比现在 */
const APY_WINDOW_SECONDS = 86_400;
const UNIT_SHARES = 10n ** 18n;
/** 超过这个年化就当作样本异常（换基准/时间跳变），不展示误导数字 */
const MAX_TRUSTED_APY = 1.0;

export type ApyKind = "aave" | "comet" | "compoundV2" | "erc4626" | "unknown";

export interface SourceApy {
  kind: ApyKind;
  /** 年化收益率，小数形式（0.0453 表示 4.53%）；null 表示暂时算不出来 */
  apy: number | null;
  /** 需要再采样一次才能估算 */
  pending?: boolean;
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 10);
}

function compound(ratePerPeriod: number, periods: number): number {
  if (!Number.isFinite(ratePerPeriod) || ratePerPeriod <= 0) return 0;
  return clamp(Math.pow(1 + ratePerPeriod, periods) - 1);
}

async function tryRead<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}

/** 依次探测适配器暴露的识别用 getter，命中哪个就是哪种适配器 */
async function detect(source: Address) {
  const [pool, comet, cToken, target, underlying] = await Promise.all([
    tryRead(() =>
      publicClient.readContract({ address: source, abi: adapterKindAbi, functionName: "pool" }),
    ),
    tryRead(() =>
      publicClient.readContract({ address: source, abi: adapterKindAbi, functionName: "comet" }),
    ),
    tryRead(() =>
      publicClient.readContract({ address: source, abi: adapterKindAbi, functionName: "cToken" }),
    ),
    tryRead(() =>
      publicClient.readContract({ address: source, abi: adapterKindAbi, functionName: "target" }),
    ),
    tryRead(() =>
      publicClient.readContract({ address: source, abi: adapterKindAbi, functionName: "underlying" }),
    ),
  ]);

  if (pool) return { kind: "aave" as const, pool, underlying };
  if (comet) return { kind: "comet" as const, comet };
  if (cToken) return { kind: "compoundV2" as const, cToken };
  if (target) return { kind: "erc4626" as const, target };
  return { kind: "unknown" as const };
}

function readSnapshot(key: string): { price: bigint; at: number } | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { p?: string; t?: number };
    if (!parsed.p || typeof parsed.t !== "number") return null;
    return { price: BigInt(parsed.p), at: parsed.t };
  } catch {
    return null;
  }
}

function writeSnapshot(key: string, price: bigint, at: number): void {
  try {
    localStorage.setItem(key, JSON.stringify({ p: price.toString(), t: at }));
  } catch {
    /* 隐私模式下不可写，忽略 */
  }
}

async function sharePrice(target: Address, blockNumber?: bigint): Promise<bigint> {
  return publicClient.readContract({
    address: target,
    abi: erc4626Abi,
    functionName: "convertToAssets",
    args: [UNIT_SHARES],
    ...(blockNumber === undefined ? {} : { blockNumber }),
  });
}

/**
 * 历史区块回推：先用近 2 万个区块估计出块时间，再定位 24 小时前的区块，
 * 读取那一点的份额价。大多数公共 RPC 与 anvil fork 都支持就近历史状态。
 */
async function erc4626ApyFromHistory(target: Address): Promise<number | null> {
  const head = await publicClient.getBlockNumber();
  const probeOffset = 20_000n;
  const probe = head > probeOffset ? head - probeOffset : 0n;
  const [headBlock, probeBlock] = await Promise.all([
    publicClient.getBlock({ blockNumber: head }),
    publicClient.getBlock({ blockNumber: probe }),
  ]);

  const probeSpan = Number(headBlock.timestamp - probeBlock.timestamp);
  const secondsPerBlock = probeSpan > 0 ? probeSpan / Number(head - probe) : 2;
  const offset = Math.round(APY_WINDOW_SECONDS / secondsPerBlock);
  if (!Number.isFinite(offset) || offset < 1000) return null;

  const past = head - BigInt(Math.min(offset, Number(head - 1n)));
  const [nowPrice, pastPrice, pastBlock] = await Promise.all([
    sharePrice(target, head),
    sharePrice(target, past),
    publicClient.getBlock({ blockNumber: past }),
  ]);

  const seconds = Number(headBlock.timestamp - pastBlock.timestamp);
  if (pastPrice === 0n || nowPrice === 0n || seconds <= 0) return null;

  const growth = Number(nowPrice) / Number(pastPrice) - 1;
  return compound(growth, SECONDS_PER_YEAR / seconds);
}

/** 回退方案：本地存份额价快照，两次访问间隔足够久就能算出年化。时间用链上块时间，避免本地时钟与链不一致 */
async function erc4626ApyFromSnapshot(target: Address, chainNow: number): Promise<SourceApy> {
  const price = await sharePrice(target);

  const key = `${SNAPSHOT_PREFIX}${target.toLowerCase()}`;
  const prev = readSnapshot(key);
  const age = prev ? chainNow - prev.at : Number.POSITIVE_INFINITY;

  let apy: number | null = null;
  if (prev && prev.price > 0n && price > 0n && age >= MIN_SAMPLE_WINDOW) {
    const growth = Number(price) / Number(prev.price);
    const raw = compound(growth - 1, SECONDS_PER_YEAR / age);
    apy = raw <= MAX_TRUSTED_APY ? raw : null;
  }

  if (!prev || age >= MAX_SAMPLE_WINDOW || age <= 0) writeSnapshot(key, price, chainNow);

  return { kind: "erc4626", apy, pending: apy === null };
}

async function erc4626Apy(target: Address): Promise<SourceApy> {
  const head = await tryRead(() => publicClient.getBlock({ blockTag: "latest" }));
  const chainNow = head ? Number(head.timestamp) : Math.floor(Date.now() / 1000);

  // 首选历史回推，失败（RPC 不支持旧状态或样本异常）再退回本地快照
  const historical = await tryRead(() => erc4626ApyFromHistory(target));
  if (historical !== null && historical > 0 && historical <= MAX_TRUSTED_APY) {
    return { kind: "erc4626", apy: historical };
  }
  return erc4626ApyFromSnapshot(target, chainNow);
}

/** 读取单个收益源的年化收益率；失败一律降级为 null，不影响页面其它数据 */
export async function readSourceApy(source: Address): Promise<SourceApy> {
  // 适配器自己采样的年化优先（keeper 每次 tick 会 record，口径与实际入账一致）
  const sampled = await tryRead(() =>
    publicClient.readContract({
      address: source,
      abi: [{ inputs: [], name: "apyBps", outputs: [{ type: "uint256" }], stateMutability: "view", type: "function" }] as const,
      functionName: "apyBps",
    }),
  );
  if (sampled && sampled > 0n) {
    const value = Number(sampled) / 10_000;
    if (value <= MAX_TRUSTED_APY) return { kind: "erc4626", apy: value };
  }

  const info = await detect(source);

  try {
    if (info.kind === "aave" && info.pool && info.underlying) {
      const data = await publicClient.readContract({
        address: info.pool,
        abi: aavePoolAbi,
        functionName: "getReserveData",
        args: [info.underlying],
      });
      const apr = Number(data.currentLiquidityRate) / 1e27;
      return { kind: "aave", apy: compound(apr / SECONDS_PER_YEAR, SECONDS_PER_YEAR) };
    }

    if (info.kind === "comet" && info.comet) {
      const utilization = await publicClient.readContract({
        address: info.comet,
        abi: cometAbi,
        functionName: "getUtilization",
      });
      const rate = await publicClient.readContract({
        address: info.comet,
        abi: cometAbi,
        functionName: "getSupplyRate",
        args: [utilization],
      });
      return { kind: "comet", apy: compound(Number(rate) / 1e18, SECONDS_PER_YEAR) };
    }

    if (info.kind === "compoundV2" && info.cToken) {
      const rate = await publicClient.readContract({
        address: info.cToken,
        abi: cTokenAbi,
        functionName: "supplyRatePerBlock",
      });
      return { kind: "compoundV2", apy: compound(Number(rate) / 1e18, BLOCKS_PER_YEAR) };
    }

    if (info.kind === "erc4626" && info.target) {
      return await erc4626Apy(info.target);
    }
  } catch {
    return { kind: info.kind, apy: null };
  }

  return { kind: "unknown", apy: null };
}
