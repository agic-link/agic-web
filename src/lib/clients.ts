import { createPublicClient, http } from "viem";
import { base } from "viem/chains";

export const publicClient = createPublicClient({
  chain: base,
  transport: http(import.meta.env.VITE_BASE_RPC_URL || undefined, {
    timeout: 8_000,
    retryCount: 1,
    retryDelay: 300,
  }),
});

/**
 * 无缓存客户端：只用来看「最新块时间」。
 * publicClient 默认会缓存 4 秒，秒级轮询会拿到同一个块。
 */
export const clockClient = createPublicClient({
  chain: base,
  cacheTime: 0,
  transport: http(import.meta.env.VITE_BASE_RPC_URL || undefined, {
    timeout: 8_000,
    retryCount: 1,
    retryDelay: 300,
  }),
});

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
