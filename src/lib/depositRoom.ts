import { parseAbi, type Address } from "viem";

import { addrAt, at, batchRead } from "./multicall";

const CAP_PROBE_ABI = parseAbi([
  "function comet() view returns (address)",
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
 * 上游还能存多少（null = 不做限制）。
 *
 * 先找适配器暴露的上游地址（comet / target / pool / cToken 里总有一个能问出来），
 * 再读 Compound V3 的 supplyCap 或 ERC-4626 的 maxDeposit。
 *
 * 两个候选 getter 都不存在的适配器（Aave）会让那一格失败——multicall 的 allowFailure
 * 正好用来表达「这个方法没有」，所以整批只需要 2 次 RPC，而不是每个适配器试 6~7 次。
 */
export async function probeDepositRooms(adapters: Address[]): Promise<(bigint | null)[]> {
  if (adapters.length === 0) return [];

  const probes = await batchRead(
    adapters.flatMap((adapter) => [
      { address: adapter, abi: CAP_PROBE_ABI, functionName: "comet" as const },
      { address: adapter, abi: CAP_PROBE_ABI, functionName: "target" as const },
      { address: adapter, abi: CAP_PROBE_ABI, functionName: "pool" as const },
      { address: adapter, abi: CAP_PROBE_ABI, functionName: "cToken" as const },
    ]),
  );

  const upstreams = adapters.map((_, index) => {
    for (let k = 0; k < 4; k += 1) {
      const value = addrAt(probes, index * 4 + k);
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
