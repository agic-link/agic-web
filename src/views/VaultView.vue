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
            <dt>{{ t("position.ethBalance") }}</dt>
            <dd>{{ formatAmount(ethBalance, 18) }} ETH</dd>
          </div>
          <div>
            <dt>{{ t("position.tokenBalance", { symbol: symbol || "—" }) }}</dt>
            <dd>{{ formatAmount(assetBalance, decimals) }} {{ symbol }}</dd>
          </div>
        </dl>
        <p v-if="!isConnected" class="hint">{{ t("position.connectHint") }}</p>
        <p v-else-if="isWeth && assetBalance < amountValue" class="hint">{{ t("position.wrapHint") }}</p>
      </div>
    </div>

    <div class="panel">
      <h2>{{ t("actions.title") }}</h2>

      <!-- 存入 / 取出 是两个独立动作，用标签页切换，共用下面这一组控件 -->
      <div class="seg" role="tablist">
        <button
          class="seg__item"
          :class="{ 'is-active': mode === 'deposit' }"
          role="tab"
          :aria-selected="mode === 'deposit'"
          @click="switchMode('deposit')"
        >
          {{ t("actions.deposit") }}
        </button>
        <button
          class="seg__item"
          :class="{ 'is-active': mode === 'withdraw' }"
          role="tab"
          :aria-selected="mode === 'withdraw'"
          @click="switchMode('withdraw')"
        >
          {{ t("actions.withdraw") }}
        </button>
      </div>

      <div class="actions">
        <label>
          {{ t("actions.amount", { symbol: symbol || "asset" }) }}
          <input v-model="amount" inputmode="decimal" placeholder="0.0" />
        </label>
        <button v-if="mode === 'deposit'" class="btn" :disabled="busy || !canDeposit" @click="deposit">
          {{ busy ? t("actions.processing") : t("actions.deposit") }}
        </button>
        <button v-else class="btn" :disabled="busy || !canWithdraw" @click="withdraw">
          {{ busy ? t("actions.processing") : t("actions.withdraw") }}
        </button>
      </div>

      <p class="hint">
        <button class="link" @click="setMax">
          {{ mode === "deposit" ? t("actions.maxDeposit") : t("actions.maxWithdraw") }}
        </button>
        · {{ mode === "deposit" ? availableLabel : redeemableLabel }}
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
            <tr v-for="row in planRows" :key="row.label">
              <td class="mono">{{ row.label }}</td>
              <td>{{ formatAmount(row.current, decimals) }}</td>
              <td>{{ formatApy(row.apyBps / 10_000) }}</td>
              <td>{{ percentOf(row.current, totalAssets) }}</td>
              <td>{{ row.live ? (row.depositRoom === 0n ? t("alloc.poolFull") : t("alloc.normal")) : t("alloc.notLive") }}</td>
              <td>{{ row.exitOnly ? t("alloc.exitOnly") : t("alloc.normal") }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="planRows.length === 0" class="hint">{{ t("alloc.noActive") }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { isAddress, parseUnits, type Address } from "viem";
import { base } from "viem/chains";

import { erc20Abi, vaultAbi, wethAbi } from "../abi";
import { vaultLabel, vaultOptions } from "../config";
import { useVaultData } from "../composables/useVaultData";import { useWallet } from "../composables/useWallet";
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
  planRows,
  blendedApy,
  loading,
  error: loadError,
  load,
} = useVaultData(vaultAddress, vaultOptions(props.address));

const { account, isConnected, walletClient } = useWallet();
const { t } = useI18n();

/** 资金分布表用的是固定计划表，与有没有存款无关 */

const userAssets = ref(0n);
/** 钱包里的标的代币（WETH / USDC）余额 */
const assetBalance = ref(0n);
/** 钱包里的原生 ETH 余额：WETH 金库可以直接 wrap 后存入 */
const ethBalance = ref(0n);
const maxDeposit = ref(0n);
const maxWithdraw = ref(0n);
const amount = ref("");
/** 存入 / 取出 两个动作分开，靠标签页切换 */
const mode = ref<"deposit" | "withdraw">("deposit");
const busy = ref(false);
const error = ref("");
const txHash = ref("");

const WETH = "0x4200000000000000000000000000000000000006" as Address;
/** 留一点 ETH 付 gas，不然 Max 会把 gas 也存进去 */
const GAS_RESERVE = 500_000_000_000_000n; // 0.0005 ETH

const isWeth = computed(() => symbol.value.toUpperCase().includes("WETH"));

/** 可动用的 ETH（扣除 gas 预留后） */
const spendableEth = computed(() => (ethBalance.value > GAS_RESERVE ? ethBalance.value - GAS_RESERVE : 0n));

/** 钱包侧真正能拿出来的上限：WETH 金库可以算上 ETH（会先 wrap） */
const walletSpendable = computed(() =>
  isWeth.value ? assetBalance.value + spendableEth.value : assetBalance.value,
);

const depositCap = computed(() => (maxDeposit.value < walletSpendable.value ? maxDeposit.value : walletSpendable.value));

const availableLabel = computed(
  () => `${t("actions.available")}: ${formatAmount(depositCap.value, decimals.value)} ${symbol.value || ""}`,
);

const redeemableLabel = computed(
  () => `${t("actions.available")}: ${formatAmount(maxWithdraw.value, decimals.value)} ${symbol.value || ""}`,
);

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
    amountValue.value <= depositCap.value,
);

const canWithdraw = computed(
  () => isConnected.value && amountValue.value > 0n && amountValue.value <= maxWithdraw.value,
);

function resetPosition(): void {
  userAssets.value = 0n;
  assetBalance.value = 0n;
  ethBalance.value = 0n;
  maxDeposit.value = 0n;
  maxWithdraw.value = 0n;
}

/** 切换存入/取出：清空输入、错误与上笔哈希，避免两边状态互污染 */
function switchMode(next: "deposit" | "withdraw"): void {
  if (mode.value === next) return;
  mode.value = next;
  amount.value = "";
  error.value = "";
  txHash.value = "";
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

    const [shareBalance, walletBal, ethBal, maxD, maxW] = await Promise.all([
      publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "balanceOf", args: [user] }),
      asset.value
        ? publicClient.readContract({
            address: asset.value,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [user],
          })
        : Promise.resolve(0n),
      publicClient.getBalance({ address: user }),
      publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "maxDeposit", args: [user] }),
      publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "maxWithdraw", args: [user] }),
    ]);

    assetBalance.value = walletBal;
    ethBalance.value = ethBal;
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

function setMax(): void {
  amount.value = toInputAmount(mode.value === "deposit" ? depositCap.value : maxWithdraw.value, decimals.value);
}

async function refreshAll(): Promise<void> {
  await load();
  await loadPosition();
}

/** 等确认，但绝不无限挂起：钱包连错链时交易永远不会出现在本站 RPC 上 */
const CONFIRM_TIMEOUT_MS = 90_000;

async function waitConfirmed(hash: `0x${string}`): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      publicClient.waitForTransactionReceipt({ hash }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(t("actions.confirmTimeout"))), CONFIRM_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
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

    // 钱包里的 WETH 不够就用原生 ETH 补：WETH.deposit{value}
    if (isWeth.value && assetBalance.value < value) {
      const shortfall = value - assetBalance.value;
      if (shortfall > spendableEth.value) throw new Error(t("actions.insufficientEth"));
      const wrapHash = await walletClient().writeContract({
        account: user,
        chain: base,
        address: WETH,
        abi: wethAbi,
        functionName: "deposit",
        value: shortfall,
      });
      await waitConfirmed(wrapHash);
    }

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
      await waitConfirmed(approveHash);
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
    await waitConfirmed(hash);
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
    await waitConfirmed(hash);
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
