<template>
  <RouterLink :to="`/vault/${item.address}`" class="vault-card">
    <div class="vault-card__head">
      <div class="vault-card__id">
        <span class="token">{{ item.symbol || item.label }}</span>
        <span class="badge" :class="{ danger: item.depositsPaused }">
          {{ item.depositsPaused ? t("status.paused") : t("status.running") }}
        </span>
      </div>
      <span class="vault-card__arrow" aria-hidden="true">↗</span>
    </div>

    <div class="vault-card__apy">
      <span class="label">{{ t("vault.apy") }}</span>
      <span class="value">{{ formatApy(item.blendedApy) }}</span>
    </div>

    <div class="alloc-bar" :title="t('vault.distribution')">
      <span
        v-for="row in rows"
        :key="row.id"
        class="alloc-bar__seg"
        :style="{ width: `${row.share}%`, background: row.color }"
      />
      <span v-if="rows.length === 0" class="alloc-bar__empty" />
    </div>

    <div class="vault-card__rows">
      <div>
        <span>{{ t("vault.tvl") }}</span>
        <b>{{ formatAmount(item.totalAssets, item.decimals) }}</b>
      </div>
      <div>
        <span>{{ t("vault.mine") }}</span>
        <b :class="{ muted: item.userAssets === 0n }">{{ formatAmount(item.userAssets, item.decimals) }}</b>
      </div>
    </div>

    <ul v-if="rows.length > 0" class="vault-card__sources">
      <li v-for="row in rows" :key="row.id">
        <span class="dot" :style="{ background: row.color }" />
        {{ row.label }}
        <span class="apy">{{ formatApy(row.apy) }}</span>
      </li>
    </ul>
  </RouterLink>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { sourceLabel } from "../config";
import { poolPlan } from "../config/pools";
import type { PortfolioVault } from "../composables/usePortfolio";
import { useI18n } from "../i18n";
import { formatAmount, formatApy } from "../lib/format";

const props = defineProps<{ item: PortfolioVault }>();
const { t } = useI18n();

const PALETTE = ["#6ee7b7", "#60a5fa", "#f0abfc", "#fbbf24", "#34d399", "#a78bfa"];

interface Row {
  id: string;
  label: string;
  /** 占比（百分数） */
  share: number;
  apy: number | null;
  color: string;
}

function colorOf(address: string): string {
  // 颜色按完整列表的序号取，过滤后颜色不会跳
  const index = props.item.sources.findIndex((source) => source.address === address);
  return PALETTE[(index < 0 ? 0 : index) % PALETTE.length] as string;
}

/**
 * 有仓位就看链上实情；空仓时用计划表兜底——
 * 池子与配比是上线前定好的，不该因为没有存款就一片空白。
 */
const rows = computed<Row[]>(() => {
  const funded = props.item.sources.filter((source) => source.current > 0n);
  const total = props.item.totalAssets;
  if (funded.length > 0 && total > 0n) {
    return funded.map((source) => ({
      id: source.address,
      label: sourceLabel(source.address),
      share: Number((source.current * 10_000n) / total) / 100,
      apy: source.apy,
      color: colorOf(source.address),
    }));
  }

  const plan = poolPlan(props.item.key);
  const sum = plan.reduce((total, entry) => total + entry.riskBps, 0);
  return plan.map((entry, index) => ({
    id: entry.label,
    label: entry.label,
    share: sum === 0 ? 0 : (entry.riskBps / sum) * 100,
    apy: entry.apyBps / 10_000,
    color: PALETTE[index % PALETTE.length] as string,
  }));
});
</script>
