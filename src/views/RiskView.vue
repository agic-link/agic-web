<template>
  <div>
    <h1>{{ t("risk.title") }}</h1>
    <p class="hint">{{ t("risk.subtitle") }}</p>
    <div v-if="VAULTS.length === 0" class="empty" style="margin-top: 16px">{{ t("risk.empty") }}</div>
    <template v-else>
      <RiskTable
        v-for="table in tables"
        :key="table.key"
        :label="table.label"
        :address="table.address"
        :decimals="table.decimals"
        :total-assets="table.totalAssets"
        :rows="table.rows"
        :blended-apy="table.blendedApy"
        :loading="table.loading"
        :error="table.error"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from "vue";

import RiskTable from "../components/RiskTable.vue";
import { useRiskPage } from "../composables/useRiskPage";
import { VAULTS } from "../config";
import { useI18n } from "../i18n";

const { t } = useI18n();
const { tables, load } = useRiskPage();

onMounted(load);
</script>
