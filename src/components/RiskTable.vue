<template>
  <section class="panel">
    <h2>{{ label }} <span class="mono">{{ shortAddress(address) }}</span></h2>
    <p v-if="error" class="err">{{ error }}</p>
    <p v-else-if="loading" class="hint">{{ t("actions.loading") }}</p>
    <p v-else-if="rows.length === 0" class="hint">{{ t("alloc.noActive") }}</p>
    <div v-else class="table-wrap">
      <table class="risk-table">
        <thead>
          <tr>
            <th>{{ t("alloc.pool") }}</th>
            <th>APY</th>
            <th>{{ t("alloc.risk") }}</th>
            <th>{{ t("alloc.amount") }}</th>
            <th>{{ t("alloc.share") }}</th>
            <th>{{ t("alloc.status") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.label">
            <td :data-label="t('alloc.pool')">
              <span class="mono cell-pool">{{ row.label }}</span>
              <em class="pool-note">{{ row.collateral }}</em>
            </td>
            <td :data-label="'APY'">{{ formatApy(row.apyBps / 10_000) }}</td>
            <td :data-label="t('alloc.risk')" class="mono">{{ (row.riskBps / 100).toFixed(0) }}%</td>
            <td :data-label="t('alloc.amount')">{{ formatAmount(row.current, decimals, 4) }}</td>
            <td :data-label="t('alloc.share')">{{ percentOf(row.current, totalAssets) }}</td>
            <td :data-label="t('alloc.status')" :class="{ hint: !row.live || row.exitOnly || row.depositRoom === 0n }">
              {{ statusLabel(row) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!loading && !error && blendedApy !== null" class="hint">
      {{ t("vault.apy") }}{{ t("common.colon") }}<strong>{{ formatApy(blendedApy) }}</strong>
    </p>
    <p v-if="!loading && !error" class="hint">{{ t("alloc.planNote") }}</p>
  </section>
</template>

<script setup lang="ts">
import type { Address } from "viem";

import type { PlanRow } from "../composables/useRiskPage";
import { useI18n } from "../i18n";
import { formatAmount, formatApy, percentOf, shortAddress } from "../lib/format";

/** 纯展示：数据由 RiskView 用一次 multicall 拉好后传进来 */
defineProps<{
  label: string;
  address: Address;
  decimals: number;
  totalAssets: bigint;
  rows: PlanRow[];
  blendedApy: number | null;
  loading: boolean;
  error: string;
}>();

const { t } = useI18n();

/** 未接入 / 仅退出 / 上游满仓 三种情况单独提示，其余算正常 */
function statusLabel(row: PlanRow): string {
  if (!row.live) return t("alloc.notLive");
  if (row.exitOnly) return t("alloc.exitOnly");
  if (row.depositRoom === 0n) return t("alloc.poolFull");
  return t("alloc.normal");
}
</script>

<style scoped>
.pool-note {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  font-style: normal;
  color: var(--muted);
}
</style>
