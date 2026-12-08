import { formatUnits } from "viem";

function trimZeros(value: string): string {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}

function groupInteger(integer: string): string {
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * 展示用格式化：
 * - 整数加千分位
 * - 四舍五入到 maxFractionDigits 位（默认 4），所以 18.999999… 会显示为 19
 * - 极小的非零值显示为 <0.0001，而不是 0 或一长串小数
 */
export function formatAmount(value: bigint, decimals: number, maxFractionDigits = 4): string {
  if (value === 0n) return "0";

  const step = 10n ** BigInt(Math.max(0, decimals - maxFractionDigits));
  const rounded = step > 1n ? ((value + step / 2n) / step) * step : value;
  if (rounded === 0n) return `<0.${"0".repeat(Math.max(0, maxFractionDigits - 1))}1`;

  const raw = formatUnits(rounded, decimals);
  const [integer, fraction = ""] = raw.split(".");
  const cut = fraction.replace(/0+$/, "");
  return cut ? `${groupInteger(integer)}.${cut}` : groupInteger(integer);
}

/** 输入框用的最大值：向下截断，避免超过余额或出现一长串小数 */
export function toInputAmount(value: bigint, decimals: number, maxFractionDigits = 4): string {
  if (decimals <= maxFractionDigits) return trimZeros(formatUnits(value, decimals));

  const factor = 10n ** BigInt(decimals - maxFractionDigits);
  const floored = (value / factor) * factor;
  return trimZeros(formatUnits(floored, decimals));
}

export function shortAddress(address?: string): string {
  if (!address) return "";
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function percentOf(part: bigint, total: bigint): string {
  if (total === 0n) return "0%";
  const bps = (part * 10_000n) / total;
  return `${(Number(bps) / 100).toFixed(1)}%`;
}

/** 年化收益率：入参是小数（0.0453），展示成 4.53% */
export function formatApy(apy: number | null | undefined): string {
  if (apy === null || apy === undefined || !Number.isFinite(apy)) return "—";
  if (apy > 0 && apy < 0.0001) return "<0.01%";
  return `${(apy * 100).toFixed(2)}%`;
}
