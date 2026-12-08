<template>
  <div>
    <h1>{{ t("risk.title") }}</h1>
    <p class="hint">{{ t("risk.subtitle") }}</p>
    <div v-if="VAULTS.length === 0" class="empty" style="margin-top: 16px">{{ t("risk.empty") }}</div>
    <RiskTable v-for="vault in VAULTS" :key="vault.key" :label="vault.label" :address="vault.address" />
  </div>
</template>

<script setup lang="ts">
import RiskTable from "../components/RiskTable.vue";
import { VAULTS } from "../config";
import { useI18n } from "../i18n";

const { t } = useI18n();
</script>
