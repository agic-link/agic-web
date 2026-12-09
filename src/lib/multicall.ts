import type { Address, ContractFunctionParameters } from "viem";

import { publicClient } from "./clients";

/**
 * 把一组只读调用合成**一次** RPC（Multicall3.aggregate3）。
 *
 * 为什么需要它：首页/池子页要读 2 个金库 × 5 个收益源 × 7 个字段，
 * 逐个 readContract 是上百个请求，光排队就要好几秒；合成 2~4 次 RPC 后
 * 基本等于一次往返的耗时。
 *
 * allowFailure：单个条目失败（例如适配器没有 `comet()` 这个方法）只返回
 * `{ ok: false }`，不会让整批作废——APY 探测正是靠这个特性。
 */
export interface Slot<T> {
  ok: boolean;
  value: T | null;
}

interface SuccessSlot {
  status: "success";
  result: unknown;
}
interface FailureSlot {
  status: "failure";
  error: Error;
}

export async function batchRead(contracts: ContractFunctionParameters[]): Promise<Slot<unknown>[]> {
  if (contracts.length === 0) return [];

  try {
    const raw = (await publicClient.multicall({
      contracts,
      allowFailure: true,
      // batchSize 按**字节**算，viem 默认会把大的批次拆成多个请求；
      // 0 = 不拆，保证一次 eth_call 拿完（anvil/公共节点都吃得下）。
      batchSize: 0,
    } as never)) as unknown as Array<SuccessSlot | FailureSlot>;

    return raw.map((item) =>
      item.status === "success" ? { ok: true, value: item.result } : { ok: false, value: null },
    );
  } catch {
    // 节点不支持 Multicall3（少数自建节点）：退回逐个读，单个失败只影响自己
    const settled = await Promise.allSettled(
      contracts.map((contract) => publicClient.readContract(contract as never)),
    );
    return settled.map((item) =>
      item.status === "fulfilled" ? { ok: true, value: item.value } : { ok: false, value: null },
    );
  }
}

/** 取指定下标的强类型结果，失败或缺失返回 null */
export function at<T>(slots: Slot<unknown>[], index: number): T | null {
  const slot = slots[index];
  if (!slot || !slot.ok) return null;
  return slot.value as T;
}

export function bigAt(slots: Slot<unknown>[], index: number, fallback = 0n): bigint {
  const value = at<bigint>(slots, index);
  return typeof value === "bigint" ? value : fallback;
}

export function addrAt(slots: Slot<unknown>[], index: number): Address | null {
  const value = at<Address>(slots, index);
  return typeof value === "string" ? value : null;
}

export function boolAt(slots: Slot<unknown>[], index: number, fallback = false): boolean {
  const value = at<boolean>(slots, index);
  return typeof value === "boolean" ? value : fallback;
}

/** uint8/uint16 这类会被 viem 解成 number，用 bigint 取会拿到 null，所以单独开一个 */
export function numAt(slots: Slot<unknown>[], index: number, fallback = 0): number {
  const value = at<number | bigint>(slots, index);
  if (typeof value === "number") return value;
  if (typeof value === "bigint") return Number(value);
  return fallback;
}
