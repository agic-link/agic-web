<template>
  <div ref="root" class="wallet">
    <button v-if="!isConnected" class="btn" :disabled="connecting" @click="connect">
      {{ connecting ? t("wallet.connecting") : t("wallet.connect") }}
    </button>

    <template v-else>
      <button class="pill wallet-trigger" :class="{ bad: isWrongChain }" @click="open = !open">
        <span class="wallet-trigger__avatar" aria-hidden="true">{{ avatar }}</span>
        <span class="wallet-trigger__addr">{{ shortAddress(account) }}</span>
        <span class="dot" :class="{ bad: isWrongChain }"></span>
      </button>

      <div v-if="open" class="wallet-menu">
        <div class="wallet-account">
          <span class="wallet-avatar">{{ avatar }}</span>
          <div class="wallet-account__id">
            <button class="wallet-copy" :title="t('wallet.copy')" @click="copyAddress">
              {{ copied ? t("wallet.copied") : shortAddress(account) }}
            </button>
            <span class="wallet-account__hint">{{ copied ? "✓" : t("wallet.copy") }}</span>
          </div>
        </div>

        <div class="wallet-stats">
          <div>
            <span>{{ t("wallet.balance") }}</span>
            <b>{{ formatAmount(balance, 18, 4) }} ETH</b>
          </div>
          <div>
            <span>{{ t("wallet.network") }}</span>
            <b class="wallet-net"><span class="dot" :class="{ bad: isWrongChain }" />{{ chainName }}</b>
          </div>
        </div>

        <template v-if="isWrongChain">
          <button class="btn warn full" @click="switchToBase">{{ t("wallet.switch") }}</button>
          <div class="wallet-chain">
            <p class="wallet-chain__title">{{ t("wallet.manualAdd") }}</p>
            <dl>
              <div><dt>Chain ID</dt><dd class="mono">{{ displayChainId }}</dd></div>
              <div><dt>RPC</dt><dd class="mono">{{ chainParams.rpcUrls[0] }}</dd></div>
              <div><dt>{{ t("wallet.network") }}</dt><dd>{{ chainParams.chainName }}</dd></div>
            </dl>
            <button class="wallet-copy wallet-chain__copy" @click="copyChainParams">
              {{ chainCopied ? t("wallet.copied") : t("wallet.copyParams") }}
            </button>
          </div>
        </template>

        <div class="wallet-actions">
          <button class="wallet-action danger" @click="disconnectAndClose">
            {{ t("wallet.disconnect") }}
            <span aria-hidden="true">⏻</span>
          </button>
        </div>
      </div>
    </template>

    <span v-if="error" class="err">{{ error }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import { useWallet } from "../composables/useWallet";
import { useI18n } from "../i18n";
import { formatAmount, shortAddress } from "../lib/format";

const {
  account,
  balance,
  copied,
  connecting,
  error,
  chainName,
  isConnected,
  isWrongChain,
  connect,
  disconnect,
  copyAddress,
  switchToBase,
  chainParams,
} = useWallet();
const { t } = useI18n();

const open = ref(false);
const root = ref<HTMLElement | null>(null);

/** 头像用地址前两位，避开图标依赖 */
const avatar = computed(() => (account.value ? account.value.slice(2, 4).toUpperCase() : "0x"));

function closeOnOutside(event: MouseEvent): void {
  if (!open.value) return;
  const el = root.value;
  if (el && !el.contains(event.target as Node)) open.value = false;
}

function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === "Escape") open.value = false;
}

onMounted(() => {
  document.addEventListener("mousedown", closeOnOutside);
  document.addEventListener("keydown", closeOnEscape);
});

onBeforeUnmount(() => {
  document.removeEventListener("mousedown", closeOnOutside);
  document.removeEventListener("keydown", closeOnEscape);
});

function disconnectAndClose(): void {
  open.value = false;
  disconnect();
}

const chainCopied = ref(false);
const displayChainId = computed(() => parseInt(chainParams.chainId, 16));

/** 自动添加失败时，用户可以把这几行直接贴进钱包的“自定义网络”里 */
async function copyChainParams(): Promise<void> {
  const text = [
    `Network: ${chainParams.chainName}`,
    `RPC: ${chainParams.rpcUrls[0]}`,
    `Chain ID: ${parseInt(chainParams.chainId, 16)}`,    `Symbol: ${chainParams.nativeCurrency.symbol}`,
  ].join("\n");
  try {
    await navigator.clipboard.writeText(text);
    chainCopied.value = true;
    setTimeout(() => (chainCopied.value = false), 1500);
  } catch {
    // 剪贴板不可用时忽略
  }
}
</script>
