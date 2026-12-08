<template>
  <div v-if="!vaultAddress" class="empty">{{ t("common.invalidVault") }}</div>

  <section v-else>
    <div class="vault-head">
      <div>
        <h1>{{ vaultLabel(props.address) }}</h1>
        <p class="mono">{{ props.address }}</p>
      </div>
      <div class="chips">
        <span class="chip">{{ symbol || "—" }}</span>
        <span class="chip" :class="{ danger: depositsPaused }">
          {{ depositsPaused ? t("status.paused") : t("status.running") }}
        </span>
      </div>
    </div>

    <p v-if="loadError" class="err">{{ loadError }}</p>

    <div class="grid">
      <div class="panel">
        <h2>{{ t("vault.details") }}</h2>
        <dl>
          <div>
            <dt>{{ t("vault.totalAssets") }}</dt>
            <dd>{{ formatAmount(totalAssets, decimals) }} {{ symbol }}</dd>
          </div>
          <div>
            <dt>{{ t("vault.apy") }}</dt>
            <dd>{{ formatApy(blendedApy) }}</dd>
          </div>
          <div>
            <dt>{{ t("vault.unrealized") }}</dt>
            <dd>{{ formatAmount(unrealized, decimals) }}</dd>
          </div>
        </dl>
      </div>

      <div class="panel">
        <h2>{{ t("position.title") }}</h2>
        <dl>
          <div>

            <dt>{{ t("position.redeemable") }}</dt>
            <dd>{{ formatAmount(userAssets, decimals) }} {{ symbol }}</dd>
          </div>
          <div>
            <dt>{{ t("position.walletBalance") }}</dt>
            <dd>{{ formatAmount(walletBalance, decimals) }} {{ symbol }}</dd>
          </div>
        </dl>
        <p v-if="!isConnected" class="hint">{{ t("position.connectHint") }}</p>
      </div>
    </div>

    <div class="panel">
      <h2>{{ t("actions.title") }}</h2>
      <div class="actions">
        <label>
          {{ t("actions.amount", { symbol: symbol || "asset" }) }}
          <input v-model="amount" inputmode="decimal" placeholder="0.0" />
        </label>
        <button class="btn" :disabled="busy || !canDeposit" @click="deposit">
          {{ busy ? t("actions.processing") : t("actions.deposit") }}
        </button>
        <button class="btn ghost" :disabled="busy || !canWithdraw" @click="withdraw">
          {{ t("actions.withdraw") }}
        </button>
      </div>
      <p class="hint">
        <button class="link" @click="setMax('deposit')">{{ t("actions.maxDeposit") }}</button>
        ·
        <button class="link" @click="setMax('withdraw')">{{ t("actions.maxWithdraw") }}</button>
      </p>
      <p v-if="!isConnected" class="hint">{{ t("actions.connectFirst") }}</p>
      <p v-if="txHash" class="ok">
        {{ t("actions.submitted") }}
        <a :href="`https://basescan.org/tx/${txHash}`" target="_blank" rel="noreferrer">{{ shortAddress(txHash) }}</a>
      </p>
      <p v-if="error" class="err">{{ error }}</p>
      <p v-if="loading" class="hint">{{ t("actions.loading") }}</p>
    </div>

    <div class="panel">
      <h2>{{ t("alloc.title") }}</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{{ t("alloc.pool") }}</th>
              <th>{{ t("alloc.amount") }}</th>
              <th>APY</th>
              <th>{{ t("alloc.share") }}</th>
              <th>{{ t("alloc.withdrawable") }}</th>
              <th>{{ t("alloc.status") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in visibleSources" :key="row.address">
              <td class="mono">{{ sourceLabel(row.address) }}</td>
              <td>{{ formatAmount(row.current, decimals) }}</td>
              <td :class="{ hint: row.apy === null }">
                {{ row.apy === null ? (row.apyPending ? t("apy.sampling") : "—") : formatApy(row.apy) }}
              </td>
              <td>{{ percentOf(row.current, totalAssets) }}</td>
              <td>{{ formatAmount(row.maxWithdraw, decimals) }}</td>
              <td>{{ row.exitOnly ? t("alloc.exitOnly") : t("alloc.normal") }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="visibleSources.length === 0" class="hint">{{ t("alloc.noActive") }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { isAddress, parseUnits, type Address } from "viem";
import { base } from "viem/chains";

import { erc20Abi, vaultAbi } from "../abi";
import { vaultLabel, sourceLabel, vaultOptions } from "../config";
import { useVaultData } from "../composables/useVaultData";
import { useWallet } from "../composables/useWallet";
import { useI18n } from "../i18n";
import { publicClient } from "../lib/clients";
import { errorMessage } from "../lib/errors";
import { formatAmount, formatApy, percentOf, shortAddress, toInputAmount } from "../lib/format";

const props = defineProps<{ address: string }>();

const vaultAddress = computed<Address | undefined>(() => (isAddress(props.address) ? props.address : undefined));

const {
  asset,
  symbol,
  decimals,
  totalAssets,
  accounted,
  depositsPaused,
  sources,
  blendedApy,
  loading,
  error: loadError,
  load,
} = useVaultData(vaultAddress, vaultOptions(props.address));

const { account, isConnected, walletClient } = useWallet();
const { t } = useI18n();

/** 与风险页一致：只列有仓位的池子 */
const visibleSources = computed(() => sources.value.filter((row) => row.current > 0n));

const userAssets = ref(0n);
const walletBalance = ref(0n);
const maxDeposit = ref(0n);
const maxWithdraw = ref(0n);
const amount = ref("");
const busy = ref(false);
const error = ref("");
const txHash = ref("");

const unrealized = computed(() => (totalAssets.value > accounted.value ? totalAssets.value - accounted.value : 0n));

const amountValue = computed(() => {
  try {
    return parseUnits(amount.value || "0", decimals.value);
  } catch {
    return 0n;
  }
});

const canDeposit = computed(
  () =>
    isConnected.value &&
    !depositsPaused.value &&
    amountValue.value > 0n &&
    amountValue.value <= maxDeposit.value,
);

const canWithdraw = computed(
  () => isConnected.value && amountValue.value > 0n && amountValue.value <= maxWithdraw.value,
);

function resetPosition(): void {
  userAssets.value = 0n;
  walletBalance.value = 0n;
  maxDeposit.value = 0n;
  maxWithdraw.value = 0n;
}

async function loadPosition(): Promise<void> {
  const vault = vaultAddress.value;
  const user = account.value;
  if (!vault) return;

  try {
    if (!user) {
      resetPosition();
      return;
    }

    const [shareBalance, walletBal, maxD, maxW] = await Promise.all([
      publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "balanceOf", args: [user] }),
      asset.value
        ? publicClient.readContract({
            address: asset.value,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [user],
          })
        : Promise.resolve(0n),
      publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "maxDeposit", args: [user] }),
      publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "maxWithdraw", args: [user] }),
    ]);

    walletBalance.value = walletBal;
    maxDeposit.value = maxD;
    maxWithdraw.value = maxW;
    userAssets.value =
      shareBalance === 0n
        ? 0n
        : await publicClient.readContract({
            address: vault,
            abi: vaultAbi,
            functionName: "convertToAssets",
            args: [shareBalance],
          });
  } catch (cause) {
    error.value = errorMessage(cause);
  }
}

function setMax(kind: "deposit" | "withdraw"): void {
  if (kind === "deposit") {
    const max = maxDeposit.value < walletBalance.value ? maxDeposit.value : walletBalance.value;
    amount.value = toInputAmount(max, decimals.value);
  } else {
    amount.value = toInputAmount(maxWithdraw.value, decimals.value);
  }
}

async function refreshAll(): Promise<void> {
  await load();
  await loadPosition();
}

async function deposit(): Promise<void> {
  const vault = vaultAddress.value;
  const user = account.value;
  const underlying = asset.value;
  if (!vault || !user || !underlying || amountValue.value <= 0n) return;

  busy.value = true;
  error.value = "";
  txHash.value = "";
  try {
    const value = amountValue.value;
    const allowance = await publicClient.readContract({
      address: underlying,
      abi: erc20Abi,
      functionName: "allowance",
      args: [user, vault],
    });

    if (allowance < value) {
      const approveHash = await walletClient().writeContract({
        account: user,
        chain: base,
        address: underlying,
        abi: erc20Abi,
        functionName: "approve",
        args: [vault, value],
      });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });
    }

    const hash = await walletClient().writeContract({
      account: user,
      chain: base,
      address: vault,
      abi: vaultAbi,
      functionName: "deposit",
      args: [value, user],
    });
    txHash.value = hash;
    await publicClient.waitForTransactionReceipt({ hash });
    amount.value = "";
    await refreshAll();
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    busy.value = false;
  }
}

async function withdraw(): Promise<void> {
  const vault = vaultAddress.value;
  const user = account.value;
  if (!vault || !user || amountValue.value <= 0n) return;

  busy.value = true;
  error.value = "";
  txHash.value = "";
  try {
    const hash = await walletClient().writeContract({
      account: user,
      chain: base,
      address: vault,
      abi: vaultAbi,
      functionName: "withdraw",
      args: [amountValue.value, user, user],
    });
    txHash.value = hash;
    await publicClient.waitForTransactionReceipt({ hash });
    amount.value = "";
    await refreshAll();
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  await load();
  await loadPosition();
});

watch(account, loadPosition);
watch(vaultAddress, async () => {
  await load();
  await loadPosition();
});
</script>
