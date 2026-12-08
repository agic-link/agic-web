<template>
  <section class="panel">
    <h2>{{ label }} <span class="mono">{{ shortAddress(address) }}</span></h2>
    <p v-if="error" class="err">{{ error }}</p>
    <p v-else-if="loading" class="hint">{{ t("actions.loading") }}</p>
    <p v-else-if="visibleSources.length === 0" class="hint">
      {{ holdOnly ? t("alloc.holdOnly") : t("alloc.noActive") }}
    </p>
    <div v-else class="table-wrap">
      <table class="risk-table">
        <thead>
          <tr>
            <th>{{ t("alloc.pool") }}</th>
            <th>{{ t("alloc.amount") }}</th>
            <th>APY</th>
            <th>{{ t("alloc.share") }}</th>
            <th>{{ t("alloc.status") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in visibleSources" :key="row.address">
            <td :data-label="t('alloc.pool')" class="mono cell-pool">{{ sourceLabel(row.address) }}</td>
            <td :data-label="t('alloc.amount')">{{ formatAmount(row.current, decimals, 4) }}</td>
            <td :data-label="'APY'" :class="{ hint: row.apy === null }">
              {{ row.apy === null ? (row.apyPending ? t("apy.sampling") : "—") : formatApy(row.apy) }}
            </td>
            <td :data-label="t('alloc.share')">{{ percentOf(row.current, totalAssets) }}</td>
            <td
              :data-label="t('alloc.status')"
              :class="{ hint: row.exitOnly || row.depositRoom === 0n }"
            >
              {{ statusLabel(row) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!loading && !error && blendedApy !== null" class="hint">
      {{ t("vault.apy") }}{{ t("common.colon") }}<strong>{{ formatApy(blendedApy) }}</strong>
    </p>
    <p v-if="!loading && !error" class="hint">{{ t("alloc.statusNote") }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from "vue";
import type { Address } from "viem";

import { useVaultData, type SourceRow } from "../composables/useVaultData";
import { sourceLabel, vaultOptions } from "../config";
import { useI18n } from "../i18n";
import { formatAmount, formatApy, percentOf, shortAddress } from "../lib/format";

const props = defineProps<{ label: string; address: Address }>();
const { t } = useI18n();

const vault = computed<Address | undefined>(() => props.address);
const options = vaultOptions(props.address);
const holdOnly = options.apyOverrideBps !== undefined;
const { decimals, totalAssets, sources, blendedApy, loading, error, load } = useVaultData(vault, options);

/** 只展示真的有钱在里面的池子，没仓位的没必占一行 */
const visibleSources = computed(() => sources.value.filter((row) => row.current > 0n));

/** 仅退出优先；然后看上游还剩不剩容量 */
function statusLabel(row: SourceRow): string {
  if (row.exitOnly) return t("alloc.exitOnly");
  if (row.depositRoom === 0n) return t("alloc.poolFull");
  return t("alloc.normal");
}

onMounted(load);
</script>
