import { isAddress, type Address } from "viem";

import { shortAddress } from "./lib/format";

export interface VaultConfig {
  key: string;
  label: string;
  address: Address;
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

export const CARD_ADDRESS: Address | undefined = envAddress(import.meta.env.VITE_CARD_AGIC);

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

export function sourceLabel(address?: string): string {
  if (!address) return "";
  return SOURCE_LABELS[address.toLowerCase()] ?? shortAddress(address);
}

export function vaultLabel(address?: string): string {
  if (!address) return "Vault";
  return VAULTS.find((vault) => vault.address.toLowerCase() === address.toLowerCase())?.label ?? "Vault";
}
