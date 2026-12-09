import { isAddress, type Address } from "viem";
import type { Chain } from "viem";

import { poolPlan } from "./config/pools";
import { shortAddress } from "./lib/format";

export interface VaultConfig {
  key: string;
  label: string;
  address: Address;
  /**
   * 金库收益不体现在链上份额价时（如 wstETH 仅靠质押升值），
   * 用这个年化（bps）展示；不填则按池子实时利率加权。
   */
  apyOverrideBps?: number;
}

function envAddress(value: string | undefined): Address | undefined {
  return value && isAddress(value) ? value : undefined;
}

const weth = envAddress(import.meta.env.VITE_VAULT_WETH);
const usdc = envAddress(import.meta.env.VITE_VAULT_USDC);

export const VAULTS: VaultConfig[] = [
  weth ? { key: "weth", label: "AGIC WETH", address: weth } : undefined,
  usdc ? { key: "usdc", label: "AGIC USDC", address: usdc } : undefined,
].filter((vault): vault is VaultConfig => vault !== undefined);

export function vaultOptions(address?: string): { apyOverrideBps?: number } {
  if (!address) return {};
  const hit = VAULTS.find((vault) => vault.address.toLowerCase() === address.toLowerCase());
  return hit?.apyOverrideBps === undefined ? {} : { apyOverrideBps: hit.apyOverrideBps };
}

/** 金库 key（weth / usdc），用来查 config/pools.ts 里固定的池子计划表 */
export function vaultKey(address?: string): string | undefined {
  if (!address) return undefined;
  return VAULTS.find((vault) => vault.address.toLowerCase() === address.toLowerCase())?.key;
}

/**
 * 单资产金库的币种展示信息。金库的 key 已经说明它是哪个币，
 * 所以不用为了 symbol/decimals 再单独拉一次 asset()。
 */
const VAULT_META: Record<string, { symbol: string; decimals: number }> = {
  weth: { symbol: "WETH", decimals: 18 },
  usdc: { symbol: "USDC", decimals: 6 },
};

export function vaultMeta(key?: string): { symbol: string; decimals: number } {
  return (key ? VAULT_META[key] : undefined) ?? { symbol: "", decimals: 18 };
}

/** 协议里用到的两个币（WETH / Base USDC），界面上的符号与精度直接取这里，不必再上链读 */
const TOKEN_META: Record<string, { symbol: string; decimals: number }> = {
  "0x4200000000000000000000000000000000000006": { symbol: "WETH", decimals: 18 },
  "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": { symbol: "USDC", decimals: 6 },
};

export function tokenMeta(address?: string): { symbol: string; decimals: number } | undefined {
  if (!address) return undefined;
  return TOKEN_META[address.toLowerCase()];
}

/** 注册表：capOf / isExitOnly 都在它上面 */
export const REGISTRY: Address | undefined = envAddress(import.meta.env.VITE_REGISTRY);

export const CARD_ADDRESS: Address | undefined = envAddress(import.meta.env.VITE_CARD_AGIC);

/**
 * 链模式：fork 演示环境 还是 Base 主网。
 * 默认从 RPC 地址推断 —— 指向 127.0.0.1 / localhost 就是 fork；也可用 `VITE_CHAIN_MODE=fork|mainnet` 强制指定。
 * 注意 fork 的 chainId 也是 8453，所以只能靠这个开关区分，不能靠链 ID。
 */
const RPC_URL = import.meta.env.VITE_BASE_RPC_URL ?? "";
const CHAIN_MODE_ENV = (import.meta.env.VITE_CHAIN_MODE ?? "").toLowerCase();

export type ChainMode = "fork" | "mainnet";

export const CHAIN_MODE: ChainMode =
  CHAIN_MODE_ENV === "fork" || CHAIN_MODE_ENV === "mainnet"
    ? (CHAIN_MODE_ENV as ChainMode)
    : /^(https?:\/\/)?(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])([:/]|$)/i.test(RPC_URL)
      ? "fork"
      : "mainnet";

/** 页面上的黄色提示条、页脚网络标签都看这个开关 */
export const IS_FORK = CHAIN_MODE === "fork";

/**
 * 链 ID 与链定义。
 *
 * fork 演示环境**必须**用非 8453 的 chainId：否则钱包分不清「真实 Base」和「本站 fork」，
 * 签名会发到主网、交易在本站永远确认不了（表现为按钮一直 Processing）。
 * 默认 845300，可用 VITE_CHAIN_ID 覆盖；主网模式固定 8453。
 */
export const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID ?? (IS_FORK ? 845300 : 8453));

/** 本站读链用的 RPC（浏览器也用它） */
export const CHAIN_RPC_URL = RPC_URL || "https://mainnet.base.org";

export const CHAIN: Chain = {
  id: CHAIN_ID,
  name: IS_FORK ? "AGIC Base Fork" : "Base",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [CHAIN_RPC_URL] } },
  blockExplorers: { default: { name: "BaseScan", url: "https://basescan.org" } },
  // Base（以及它的 fork）上 Multicall3 是同一个地址；viem 的 multicall() 靠它把多次读合成一笔
  contracts: {
    multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" },
  },
};

/** 组织地址：页脚 GitHub 入口，换组织改 .env 的 VITE_GITHUB_ORG 即可 */
export const GITHUB_ORG = (import.meta.env.VITE_GITHUB_ORG || "agic-link").replace(/^@|\/$/g, "");

export const GITHUB_URL = `https://github.com/${GITHUB_ORG}`;

/** 分红路由：只用来读分成比例与结算周期 */
export const FEE_ROUTER: Address | undefined = envAddress(import.meta.env.VITE_FEE_ROUTER);

const SOURCE_LABELS: Record<string, string> = (() => {
  try {
    const raw = import.meta.env.VITE_SOURCE_LABELS;
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key.toLowerCase(), value]));
  } catch {
    return {};
  }
})();

/**
 * 某些收益源在链上量不出年化（例如 wstETH 靠 DEX 价差，12 小时里不足一跳），
 * 用 `VITE_SOURCE_APY_BPS={"0x...":300}` 按地址补一个展示值。
 */
const SOURCE_APY_BPS: Record<string, number> = (() => {
  try {
    const raw = import.meta.env.VITE_SOURCE_APY_BPS;
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key.toLowerCase(), Number(value)]));
  } catch {
    return {};
  }
})();

export function sourceApyBps(address?: string): number | undefined {
  if (!address) return undefined;
  const hit = SOURCE_APY_BPS[address.toLowerCase()];
  return Number.isFinite(hit) ? hit : undefined;
}

export function sourceLabel(address?: string): string {
  if (!address) return "";
  return SOURCE_LABELS[address.toLowerCase()] ?? shortAddress(address);
}

export function vaultLabel(address?: string): string {
  if (!address) return "Vault";
  return VAULTS.find((vault) => vault.address.toLowerCase() === address.toLowerCase())?.label ?? "Vault";
}

/**
 * 某个金库的收益源地址，顺序与计划表一致。
 *
 * 靠「VITE_SOURCE_LABELS 的 address→名称」∩「计划表里的名称」得来——
 * 有了它，首页/池子页可以在**一次** multicall 里把所有池子的数据读完，
 * 不需要先调 `sources()` 再补一轮（那是多出来的一次串行 RPC）。
 *
 * 拿不到（没配 VITE_SOURCE_LABELS 的开发环境）时返回空数组，调用方退回读链上 `sources()`。
 */
export function vaultSourceAddresses(key?: string): Address[] {
  if (!key) return [];
  const labels = new Set(poolPlan(key).map((entry) => entry.label));
  if (labels.size === 0) return [];
  return Object.entries(SOURCE_LABELS)
    .filter(([, label]) => labels.has(label))
    .map(([address]) => address as Address);
}
