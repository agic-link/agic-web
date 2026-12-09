import { createPublicClient, custom, http, type EIP1193Provider } from "viem";

import { CHAIN, CHAIN_ID, CHAIN_RPC_URL } from "../config";

/** 本站自己的 RPC（也是「没连钱包」时的默认读取节点） */
export const siteClient = createPublicClient({
  chain: CHAIN,
  transport: http(CHAIN_RPC_URL || undefined, {
    timeout: 8_000,
    retryCount: 1,
    retryDelay: 300,
  }),
});

/**
 * 扫日志 / 扫块专用：钱包节点的 eth_getLogs 通常限区间，甚至直接禁用，
 * 所以历史记录一律走本站 RPC，不受「读请求走钱包」策略影响。
 */
export const archiveClient = siteClient;

/**
 * 无缓存客户端：只用来看「最新块时间」。
 * publicClient 默认会缓存 4 秒，秒级轮询会拿到同一个块。
 */
export const clockClient = createPublicClient({
  chain: CHAIN,
  cacheTime: 0,
  transport: http(CHAIN_RPC_URL || undefined, {
    timeout: 8_000,
    retryCount: 1,
    retryDelay: 300,
  }),
});

/* ------------------------------------------------------------------ */
/*        读请求优先走用户钱包的 RPC（省掉本站节点的读流量）           */
/* ------------------------------------------------------------------ */

type Client = typeof siteClient;

let walletReadClient: Client | null = null;
/** 当前钱包读节点对应的 chainId（链变了要重建） */
let walletReadChainId: number | undefined;

/**
 * 钱包连上且链正确时，读请求改走钱包自己的节点（MetaMask/OKX 等自带 RPC）。
 * 上主网之后这一步能省掉大量本站 RPC 调用。
 *
 * 判定只看 chainId：`eth_chainId` 不需要账户授权，所以没点「连接钱包」也能生效；
 * 只要它不等于本站的 CHAIN_ID 就禁用，否则会读到另一条链的数据。
 */
export function setWalletReadProvider(provider?: EIP1193Provider, chainId?: number): void {
  if (!provider || chainId !== CHAIN_ID) {
    walletReadClient = null;
    walletReadChainId = undefined;
    return;
  }
  if (walletReadClient && walletReadChainId === chainId) return;
  walletReadClient = createPublicClient({
    chain: CHAIN,
    cacheTime: 0,
    transport: custom(provider, { retryCount: 0 }),
  }) as unknown as Client;
  walletReadChainId = chainId;
}

/** 从钱包读 chainId（无需授权账户）并据此决定读节点，返回读到的 chainId */
export async function syncReadProvider(provider: EIP1193Provider): Promise<number | undefined> {
  try {
    const hex = (await provider.request({ method: "eth_chainId" })) as string;
    const id = Number(hex);
    setWalletReadProvider(provider, id);
    return id;
  } catch {
    setWalletReadProvider(undefined);
    return undefined;
  }
}

/** 当前读请求实际使用的节点是钱包还是本站 */
export function readNodeLabel(): "wallet" | "site" {
  return walletReadClient ? "wallet" : "site";
}

/** 这些是只读调用：钱包节点失败时自动回退到本站 RPC，避免个别钱包不支持某些方法导致页面空白 */
const FALLBACK_METHODS = new Set<PropertyKey>([
  "readContract",
  "multicall",
  "call",
  "simulateContract",
  "estimateGas",
  "getBalance",
  "getBlock",
  "getBlockNumber",
  "getChainId",
  "getGasPrice",
  "getTransaction",
  "getTransactionReceipt",
  "getTransactionCount",
  "waitForTransactionReceipt",
]);

/**
 * 读请求的统一入口：默认走本站节点，钱包可用时改走钱包节点。
 * 用 Proxy 而不是改调用点 —— 全站几十处 `publicClient.xxx` 不用动。
 */
export const publicClient: Client = new Proxy(siteClient, {
  get(target, prop, receiver) {
    const source: Client = walletReadClient ?? target;
    const value = Reflect.get(source as object, prop, receiver);
    if (typeof value !== "function") return value;

    if (source === target || !FALLBACK_METHODS.has(prop)) {
      return (value as (...args: unknown[]) => unknown).bind(source);
    }

    // 钱包节点报错就退回本站 RPC（节点能力差异，链上数据应一致）
    return async (...args: unknown[]) => {
      try {
        return await (value as (...a: unknown[]) => Promise<unknown>).apply(source, args);
      } catch {
        const fallback = Reflect.get(target as object, prop, target) as (...a: unknown[]) => Promise<unknown>;
        return fallback.apply(target, args);
      }
    };
  },
}) as Client;

/** 给一组链上读加硬超时，避免 RPC 卡住时 UI 一直 loading */
export function withTimeout<T>(promise: Promise<T>, ms = 6_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("RPC timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
