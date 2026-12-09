<template>
  <div>
    <header class="page-head">
      <div>
        <h1>{{ t("history.title") }}</h1>
        <p class="hint">{{ t("history.subtitle") }}</p>
      </div>
      <button class="btn ghost icon-left" :disabled="loading || !isConnected" @click="load">
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        {{ t("history.refresh") }}
      </button>
    </header>

    <p v-if="!isConnected" class="empty">{{ t("history.connect") }}</p>
    <p v-else-if="error" class="err">{{ error }}</p>
    <p v-else-if="loading" class="hint">{{ t("actions.loading") }}</p>
    <p v-else-if="records.length === 0" class="empty">{{ t("history.empty") }}</p>

    <ol v-else class="timeline">
      <li v-for="record in records" :key="record.id" class="timeline__item" :class="`is-${record.kind}`">
        <span class="timeline__dot" aria-hidden="true" />
        <div class="timeline__body">
          <div class="timeline__row">
            <span class="timeline__kind">{{ kindLabel(record) }}</span>
            <span class="timeline__time" :title="timeFull(record.timestamp)">{{ time(record.timestamp) }}</span>
          </div>
          <div class="timeline__row">
            <b class="timeline__amount">
              {{ record.label ?? `${formatAmount(record.amount, record.decimals, 6)} ${record.symbol}` }}
            </b>
            <a
              class="timeline__tx"
              :href="`https://basescan.org/tx/${record.txHash}`"
              target="_blank"
              rel="noreferrer"
              :title="record.txHash"
            >
              {{ shortAddress(record.txHash) }}
              <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
                <path
                  d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </a>
          </div>
        </div>
      </li>
    </ol>

    <p class="hint">
      {{
        configuredFrom
          ? t("history.fromBlockHint", { block: configuredFrom })
          : t("history.rangeHint", { blocks: "10,000" })
      }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, watch } from "vue";

import { useHistory, type HistoryRecord } from "../composables/useHistory";
import { useWallet } from "../composables/useWallet";
import { useI18n } from "../i18n";
import { formatAmount, formatRelative, formatTime, formatTimeFull, shortAddress } from "../lib/format";

const { account, isConnected } = useWallet();
const { t, tag } = useI18n();
const { records, loading, error, nowTs, load } = useHistory(account);

const configuredFrom = import.meta.env.VITE_HISTORY_FROM_BLOCK;

function kindLabel(record: HistoryRecord): string {
  if (record.kind === "deposit") return t("history.deposit");
  if (record.kind === "withdraw") return t("history.withdraw");

  if (record.kind === "mint") {
    return `${t("history.mint")} ${t("history.card", { id: record.tokenId?.toString() ?? "?" })}`;
  }

  const ids = record.tokenIds ?? [];
  if (ids.length > 1) {
    return `${t("history.claim")} ${t("history.cards", {
      from: ids[0]?.toString() ?? "?",
      to: ids[ids.length - 1]?.toString() ?? "?",
    })}`;
  }

  const id = ids[0] ?? record.tokenId;
  return `${t("history.claim")} ${t("history.card", { id: id?.toString() ?? "?" })}`;
}

function time(timestamp: number): string {
  // 相对「链上现在」；绝对时间放到 hover 里，按用户本地时区显示
  return nowTs.value ? formatRelative(timestamp, nowTs.value) : formatTime(timestamp, tag.value);
}

function timeFull(timestamp: number): string {
  return formatTimeFull(timestamp, tag.value);
}

onMounted(load);
watch(account, load);
</script>
