<template>
  <div v-if="!VAULTS.length" class="empty">{{ t("vaults.empty") }}</div>

  <template v-else>
    <section class="hero">
      <div class="hero__copy">
        <span class="eyebrow">
          <span class="dot" />
          {{ t("home.eyebrow") }}
        </span>
        <h1>
          {{ t("home.title1") }}<br />
          <span class="grad">{{ t("home.title2") }}</span>
        </h1>
        <p class="hero__sub">{{ t("home.subtitle") }}</p>
        <div class="hero__meta">
          <div>
            <span>{{ t("home.metaVaults") }}</span>
            <b>{{ vaults.length }}</b>
          </div>
          <div>
            <span>{{ t("home.metaChain") }}</span>
            <b>Base</b>
          </div>
          <div>
            <span>{{ t("home.metaType") }}</span>
            <b>ERC-4626</b>
          </div>
        </div>
      </div>

      <aside class="position-panel">
        <header>
          <h2>{{ t("home.position") }}</h2>
          <span class="badge">{{ isConnected ? t("status.running") : t("home.readonly") }}</span>
        </header>

        <div v-if="!isConnected" class="position-empty">
          <p>{{ t("home.connectHint") }}</p>
          <button v-if="hasWallet" class="btn" @click="connect">{{ t("wallet.connect") }}</button>
          <p v-else class="hint">{{ t("wallet.noWallet") }}</p>
        </div>

        <template v-else>
          <ul v-if="holdings.length" class="holdings">
            <li v-for="holding in holdings" :key="holding.symbol">
              <span class="holdings__symbol">{{ holding.symbol }}</span>
              <b>{{ formatAmount(holding.amount, holding.decimals) }}</b>
            </li>
          </ul>
          <p v-else class="hint">{{ t("home.noPosition") }}</p>

          <ul class="position-vaults">
            <li v-for="vault in vaults" :key="vault.key">
              <span>{{ vault.symbol || vault.label }}</span>
              <span class="muted">{{ formatApy(vault.blendedApy) }}</span>
            </li>
          </ul>        </template>

        <p v-if="portfolioError" class="err">{{ portfolioError }}</p>
      </aside>
    </section>

    <section class="vaults">
      <header class="section-head">
        <h2>{{ t("home.vaults") }}</h2>
        <span class="muted">{{ t("home.vaultsHint") }}</span>
      </header>
      <div class="cards">
        <VaultCard v-for="vault in vaults" :key="vault.key" :item="vault" />
      </div>
    </section>
  </template>
</template>

<script setup lang="ts">
import { onMounted, watch } from "vue";

import VaultCard from "../components/VaultCard.vue";
import { usePortfolio } from "../composables/usePortfolio";
import { useWallet } from "../composables/useWallet";
import { VAULTS } from "../config";
import { useI18n } from "../i18n";
import { formatAmount, formatApy } from "../lib/format";

const { t } = useI18n();
const { account, isConnected, hasWallet, connect } = useWallet();
const { vaults, holdings, loading, error: portfolioError, load } = usePortfolio();

onMounted(load);
watch(account, load);
</script>
