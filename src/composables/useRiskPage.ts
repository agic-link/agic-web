import { computed, ref } from "vue";
import type { Address, ContractFunctionParameters } from "viem";

import { registryAbi, vaultAbi, yieldSourceAbi } from "../abi";
import { REGISTRY, VAULTS, sourceLabel, vaultSourceAddresses } from "../config";
import { poolPlan } from "../config/pools";
import { probeDepositRooms } from "../lib/depositRoom";
import { errorMessage } from "../lib/errors";
import { at, batchRead, bigAt, boolAt } from "../lib/multicall";

/** 计划表里的一行：评估值 + 链上实情（live=false 表示这个池子还没接上链） */
export interface PlanRow {
  label: string;
  apyBps: number;
  riskBps: number;
  collateral: string;
  current: bigint;
  exitOnly: boolean;
  /** 上游还能承接多少资产；null 表示读不到（不做限制） */
  depositRoom: bigint | null;
  live: boolean;
}

export interface RiskTableData {
  key: string;
  label: string;
  address: Address;
  decimals: number;
  totalAssets: bigint;
  rows: PlanRow[];
  /** 按风险权重加权的评估年化 */
  blendedApy: number | null;
  loading: boolean;
  error: string;
}

function plannedApy(key: string): number | null {
  let weight = 0;
  let sum = 0;
  for (const entry of poolPlan(key)) {
    weight += entry.riskBps;
    sum += (entry.apyBps / 10_000) * entry.riskBps;
  }
  return weight === 0 ? null : sum / weight;
}

/**
 * 池子页的数据源：**两个金库、十来个池子在同一次 multicall 里读完**。
 *
 * 之所以能做到一次：收益源地址不再从链上 `sources()` 现读，而是由
 * 「VITE_SOURCE_LABELS ∩ 计划表」静态得出（见 config.vaultSourceAddresses）。
 * 于是「金库总资产 + 每个池子的余额/可提/上限/仅退出」彼此没有依赖，可以一把打包。
 *
 * 唯一需要第二次往返的是「上游还能存多少」——它得先问出上游地址才知道读谁，
 * 所以放到首屏之后异步补，不挡表格出现（状态列会从「正常」变成「池子满」）。
 */
export function useRiskPage() {
  const tables = ref<RiskTableData[]>(
    VAULTS.map((vault) => ({
      key: vault.key,
      label: vault.label,
      address: vault.address,
      decimals: vault.key === "usdc" ? 6 : 18,
      totalAssets: 0n,
      rows: poolPlan(vault.key).map((entry) => ({
        label: entry.label,
        apyBps: entry.apyBps,
        riskBps: entry.riskBps,
        collateral: entry.collateral,
        current: 0n,
        exitOnly: false,
        depositRoom: null,
        live: false,
      })),
      blendedApy: plannedApy(vault.key),
      loading: true,
      error: "",
    })),
  );
  const loading = ref(false);
  let runId = 0;

  /** 收益源地址：优先用静态映射；没配标签的开发环境退回读一次 sources() */
  async function resolveSources(): Promise<Address[][]> {
    const lists = VAULTS.map((vault) => vaultSourceAddresses(vault.key));
    const missing = VAULTS.filter((_, index) => lists[index]?.length === 0);
    if (missing.length === 0) return lists;

    const slots = await batchRead(
      missing.map((vault) => ({ address: vault.address, abi: vaultAbi, functionName: "sources" as const })),
    );
    missing.forEach((vault, i) => {
      const index = VAULTS.indexOf(vault);
      lists[index] = at<Address[]>(slots, i) ?? [];
    });
    return lists;
  }

  async function load(): Promise<void> {
    loading.value = true;
    const run = ++runId;

    try {
      const lists = await resolveSources();

      // 一次 multicall：金库总资产 / 未结算收益 / 是否暂停 + 每个池子的余额 / 可提 / 上限 / 仅退出
      const calls: ContractFunctionParameters[] = [];
      const vaultHead: number[] = [];
      const sourceHead: number[][] = [];
      const stride = REGISTRY ? 4 : 2;

      VAULTS.forEach((vault, i) => {
        vaultHead.push(calls.length);
        calls.push(
          { address: vault.address, abi: vaultAbi, functionName: "totalAssets" },
          { address: vault.address, abi: vaultAbi, functionName: "depositsPaused" },
        );

        const heads: number[] = [];
        for (const source of lists[i] ?? []) {
          heads.push(calls.length);
          calls.push(
            { address: source, abi: yieldSourceAbi, functionName: "totalAssets" },
            { address: source, abi: yieldSourceAbi, functionName: "maxWithdraw" },
            ...(REGISTRY
              ? [
                  { address: REGISTRY, abi: registryAbi, functionName: "capOf" as const, args: [vault.address, source] },
                  { address: REGISTRY, abi: registryAbi, functionName: "isExitOnly" as const, args: [vault.address, source] },
                ]
              : []),
          );
        }
        sourceHead.push(heads);
      });

      const slots = await batchRead(calls);
      if (run !== runId) return;

      const byLabel: Map<string, { current: bigint; exitOnly: boolean }>[] = VAULTS.map((_, i) => {
        const map = new Map<string, { current: bigint; exitOnly: boolean }>();
        (lists[i] ?? []).forEach((source, k) => {
          // 每个池子占 stride 格：0=totalAssets 1=maxWithdraw 2=capOf 3=isExitOnly
          const base = sourceHead[i]?.[k] ?? 0;
          map.set(sourceLabel(source), {
            current: bigAt(slots, base),
            exitOnly: REGISTRY ? boolAt(slots, base + 3) : false,
          });
        });
        return map;
      });

      tables.value = VAULTS.map((vault, i) => {
        const live = byLabel[i] ?? new Map();
        const total = bigAt(slots, vaultHead[i] ?? 0);
        return {
          key: vault.key,
          label: vault.label,
          address: vault.address,
          decimals: vault.key === "usdc" ? 6 : 18,
          totalAssets: total,
          rows: poolPlan(vault.key).map((entry) => {
            const hit = live.get(entry.label);
            return {
              label: entry.label,
              apyBps: entry.apyBps,
              riskBps: entry.riskBps,
              collateral: entry.collateral,
              current: hit?.current ?? 0n,
              exitOnly: hit?.exitOnly ?? false,
              depositRoom: null,
              live: hit !== undefined,
            };
          }),
          blendedApy: plannedApy(vault.key),
          loading: false,
          error: "",
        };
      });

      // 首屏之后再补「上游还能存多少」：要先用一次往返问出上游地址
      void enrichDepositRoom(lists, run);
    } catch (cause) {
      if (run !== runId) return;
      tables.value = tables.value.map((item) => ({ ...item, loading: false, error: errorMessage(cause) }));
    } finally {
      if (run === runId) loading.value = false;
    }
  }

  async function enrichDepositRoom(lists: Address[][], run: number): Promise<void> {
    try {
      const flat: Address[] = [];
      const owners: { table: number; label: string }[] = [];
      lists.forEach((list, i) => {
        for (const source of list) {
          flat.push(source);
          owners.push({ table: i, label: sourceLabel(source) });
        }
      });
      if (flat.length === 0) return;

      const rooms = await probeDepositRooms(flat);
      if (run !== runId) return;

      const next = tables.value.map((item) => ({ ...item }));
      owners.forEach((owner, index) => {
        const table = next[owner.table];
        if (!table) return;
        const row = table.rows.find((candidate) => candidate.label === owner.label);
        if (row) row.depositRoom = rooms[index] ?? null;
      });
      tables.value = next;
    } catch {
      // 容量只是额外信息，读不到就不影响表格
    }
  }

  /** 全局加权年化（按各池子风险权重） */
  const blendedApy = computed<number | null>(() => {
    let weight = 0;
    let sum = 0;
    for (const table of tables.value) {
      for (const row of table.rows) {
        weight += row.riskBps;
        sum += (row.apyBps / 10_000) * row.riskBps;
      }
    }
    return weight === 0 ? null : sum / weight;
  });

  return { tables, loading, blendedApy, load };
}
