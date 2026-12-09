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

/**
 * 把链上秒级时间戳显示成**用户本地时区**的时间。
 *
 * 显式传 `timeZone`（浏览器解析出来的那个），不再依赖各浏览器对默认行为的小差异；
 * 跨年的记录补上年份，否则只显示月-日 时:分。
 */
export function formatTime(seconds: number, locale = "zh-CN"): string {
  if (!seconds) return "—";
  const date = new Date(seconds * 1000);
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();

  return date.toLocaleString(locale, {
    ...(sameYear ? {} : { year: "numeric" as const }),
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: TIME_ZONE,
  });
}

/** 悬浮提示用的完整时间（带秒和时区名） */
export function formatTimeFull(seconds: number, locale = "zh-CN"): string {
  if (!seconds) return "";
  return new Date(seconds * 1000).toLocaleString(locale, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: TIME_ZONE,
    timeZoneName: "short",
  });
}

/** 浏览器所在时区（用户本地时区），用于上面两个函数 */
export const TIME_ZONE = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
})();

/**
 * 相对时间：「刚刚 / 3 分钟前 / 2 小时前 / 5 天前」。
 *
 * 基准也必须是**链上时间**（区块时间戳），不能用本机时间：
 * fork 链的区块时间与墙钟本来就不一致，拿墙钟减链上时间会出现「未来」。
 */
export function formatRelative(seconds: number, nowSeconds: number): string {
  if (!seconds) return "—";
  const delta = Math.max(0, nowSeconds - seconds);
  if (delta < 45) return "刚刚";
  if (delta < 3600) return `${Math.floor(delta / 60)} 分钟前`;
  if (delta < 86400) return `${Math.floor(delta / 3600)} 小时前`;
  if (delta < 86400 * 30) return `${Math.floor(delta / 86400)} 天前`;
  return `${Math.floor(delta / (86400 * 30))} 个月前`;
}
