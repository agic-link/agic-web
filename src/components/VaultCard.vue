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
        v-for="seg in segments"
        :key="seg.address"
        class="alloc-bar__seg"
        :style="{ width: `${seg.share}%`, background: seg.color }"
      />
      <span v-if="segments.length === 0" class="alloc-bar__empty" />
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

    <ul v-if="visibleSources.length > 0" class="vault-card__sources">
      <li v-for="source in visibleSources" :key="source.address">
        <span class="dot" :style="{ background: colorOf(source.address) }" />
        {{ sourceLabel(source.address) }}
        <span class="apy">{{ formatApy(source.apy) }}</span>
      </li>
    </ul>
  </RouterLink>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { sourceLabel } from "../config";
import type { PortfolioVault } from "../composables/usePortfolio";
import { useI18n } from "../i18n";
import { formatAmount, formatApy } from "../lib/format";

const props = defineProps<{ item: PortfolioVault }>();
const { t } = useI18n();

const PALETTE = ["#6ee7b7", "#60a5fa", "#f0abfc", "#fbbf24", "#34d399", "#a78bfa"];

/** 与风险页保持一致：没仓位的池子不展示 */
const visibleSources = computed(() => props.item.sources.filter((source) => source.current > 0n));

function colorOf(address: string): string {
  // 颜色按完整列表的序号取，过滤后颜色不会跳
  const index = props.item.sources.findIndex((source) => source.address === address);
  return PALETTE[(index < 0 ? 0 : index) % PALETTE.length] as string;
}

const segments = computed(() => {
  const total = props.item.totalAssets;
  if (total === 0n) return [];
  return props.item.sources
    .filter((source) => source.current > 0n)
    .map((source) => ({
      address: source.address,
      share: Number((source.current * 10_000n) / total) / 100,
      color: colorOf(source.address),
    }));
});
</script>
