<template>
  <div v-if="!CARD_ADDRESS" class="empty">{{ t("cards.notConfigured") }}</div>

  <div v-else>
    <header class="page-head">
      <div>
        <h1>{{ t("cards.title") }}</h1>
        <p class="hint">{{ t("cards.subtitle") }}</p>
      </div>
    </header>

    <!-- 铸造/领取的反馈放在页面顶部，错误不会被挤到下面看不见 -->
    <p v-if="error" class="err">{{ error }}</p>
    <p v-if="notice" class="notice">{{ notice }}</p>

    <div class="tiers">
      <article
        v-for="tier in tiers"
        :key="tier.id"
        class="tier-card"
        :class="`tier-card--w${tier.weight}`"
      >
        <div class="tier-card__face">
          <!-- 卡面只有一套：链上 SVG（tierImage），不用先铸造也能拿 -->
          <img
            v-if="tierArt[tier.id]"
            class="tier-card__art"
            :src="tierArt[tier.id]"
            :alt="`Card ${tier.weight}x`"
          />
        </div>

        <div class="tier-card__meta">
          <div>
            <span>{{ t("cards.price") }}</span>
            <b>{{ fmt(tier.price) }} WETH</b>
          </div>
          <div>
            <span>{{ t("cards.supply") }}</span>
            <b>{{ tier.minted }}/{{ tier.maxSupply }}</b>
          </div>
        </div>

        <div class="tier-progress">
          <span :style="{ width: progress(tier) }" />
        </div>

        <button
          class="btn full"
          :disabled="busy || !isConnected || tier.minted >= tier.maxSupply || !canAfford(tier)"
          @click="mint(tier.id)"
        >
          {{
            busy && busyTierId === tier.id && busyLabel
              ? busyLabel
              : tier.minted >= tier.maxSupply
                ? t("cards.soldOut")
                : !canAfford(tier)
                  ? t("cards.insufficient")
                  : needsApproval(tier)
                    ? t("cards.approveAndMint")
                    : t("cards.mint")
          }}
        </button>
      </article>
    </div>

    <!-- 卡片只收 WETH，钱包里只有 ETH 时说明一下：提交时会自动 wrap 差额 -->
    <p v-if="isConnected && needWrap" class="hint">{{ t("actions.wrapHint") }}</p>

    <p class="hint tiers-note">{{ t("cards.shareNote", { total: totalWeight }) }}</p>

    <section class="panel">
      <h2>{{ t("cards.splitTitle") }}</h2>
      <p class="hint split-lead">{{ t("cards.splitSubtitle") }}</p>
      <ol class="split-steps">
        <li class="split-step">
          <i aria-hidden="true">1</i>
          <b>{{ t("cards.step1Title") }}</b>
          <p>{{ t("cards.step1Body", { fee: feeLabel }) }}</p>
        </li>
        <li class="split-step">
          <i aria-hidden="true">2</i>
          <b>{{ t("cards.step2Title") }}</b>
          <p>{{ t("cards.step2Body") }}</p>
        </li>
        <li class="split-step">
          <i aria-hidden="true">3</i>
          <b>{{ t("cards.step3Title") }}</b>
          <p>{{ t("cards.step3Body") }}</p>
        </li>
        <li class="split-step">
          <i aria-hidden="true">4</i>
          <b>{{ t("cards.step4Title") }}</b>
          <p>{{ t("cards.step4Body") }}</p>
        </li>
      </ol>

      <div class="waterfall">
        <div class="waterfall__row">
          <span>{{ t("cards.toDepositors") }}</span>
          <b>{{ pctOf(1 - feeShare) }}</b>
        </div>
        <div class="waterfall__row is-cards">
          <span>{{ t("cards.toCards") }}</span>
          <b>{{ pctOf(feeShare * cardShare) }}</b>
        </div>
        <div class="waterfall__row is-protocol">
          <span>{{ t("cards.toProtocol") }}</span>
          <b>{{ pctOf(feeShare * (1 - cardShare)) }}</b>
        </div>
      </div>
      <p class="hint">
        {{ t("cards.waterfallNote", { fee: feeLabel, cardShare: pctOf(cardShare) }) }}
      </p>
    </section>

    <section class="panel panel--solid">
      <h2>{{ t("cards.poolTitle") }}</h2>
      <div class="pool-grid">
        <div v-for="item in rewards" :key="item.address" class="pool-cell">
          <div class="pool-cell__top">
            <b>{{ item.symbol }}</b>
            <span class="pool-cell__state" :class="{ 'is-empty': (item.pooled ?? 0n) === 0n }">
              {{ (item.pooled ?? 0n) === 0n ? t("cards.poolDrained") : t("cards.poolWaiting") }}
            </span>
          </div>
          <div class="pool-cell__row">
            <span>{{ t("cards.poolFunded") }}</span>
            <b class="mono">{{ formatAmount(item.funded ?? 0n, item.decimals, 4) }}</b>
          </div>
          <div class="pool-cell__row">
            <span>{{ t("cards.poolRemaining") }}</span>
            <b class="mono">{{ formatAmount(item.pooled ?? 0n, item.decimals, 4) }}</b>
          </div>
        </div>
      </div>
      <p class="hint">{{ t("cards.poolNote") }}</p>
    </section>

    <section class="panel panel--solid">
      <div class="panel-head">
        <h2>{{ t("cards.myCards") }}</h2>
        <!-- 只有一张卡时「全部卡片一起领」和行内「领取本卡」是同一个动作，不重复展示 -->
        <button
          v-if="myCards.length > 1"
          class="btn tiny"
          :disabled="busy || !hasClaimable"
          @click="claimEverything()"
        >
          {{ t("cards.claimEverything") }}
        </button>
      </div>
      <p v-if="!isConnected" class="hint">{{ t("cards.connectFirst") }}</p>
      <p v-else-if="loading" class="hint">{{ t("actions.loading") }}</p>
      <p v-else-if="myCards.length === 0" class="hint">{{ t("cards.noCards") }}</p>
      <p v-else-if="cardPoolEmpty" class="hint hint--tight">{{ t("cards.pendingWaiting") }}</p>
      <p v-else class="hint hint--tight">{{ t("cards.pendingLive") }}</p>
      <!-- 领取的反馈要在按钮附近，否则会以为「点了没反应」 -->
      <p v-if="notice" class="notice">{{ notice }}</p>
      <p v-if="error" class="err">{{ error }}</p>
      <div v-if="isConnected && !loading && myCards.length > 0" class="table-wrap">
        <table class="cards-table">
          <thead>
            <tr>
              <th>{{ t("cards.token") }}</th>
              <th>{{ t("cards.tier") }}</th>
              <th v-for="reward in rewards" :key="`p-${reward.address}`">
                {{ t("cards.pending") }} {{ reward.symbol }}
              </th>
              <th v-for="reward in rewards" :key="`c-${reward.address}`" class="dim">
                {{ t("cards.claimed") }} {{ reward.symbol }}
              </th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in liveRows" :key="row.tokenId.toString()">
              <td :data-label="t('cards.token')" class="cell-id">#{{ row.tokenId.toString() }}</td>
              <td :data-label="t('cards.tier')">{{ t("cards.tierName", { weight: row.weight }) }}</td>
              <td
                v-for="(cell, index) in row.cells"
                :key="index"
                :data-label="`${t('cards.pending')} ${rewards[index]?.symbol ?? ''}`"
                class="strong live"
              >
                <span class="num">{{ cell.text }}</span>
              </td>
              <td
                v-for="(_, index) in rewards"
                :key="`cv-${index}`"
                :data-label="`${t('cards.claimed')} ${rewards[index]?.symbol ?? ''}`"
                class="dim mono"
              >
                <span class="num">{{ formatAmount(row.claimed?.[index] ?? 0n, rewards[index]?.decimals ?? 18, 4) }}</span>
              </td>
              <td class="right cell-action">
                <button class="btn tiny" :disabled="busy || !row.claimable" @click="claimAll(row.tokenId)">
                  {{ row.claimable ? t("cards.claimAll") : t("cards.claimNothing") }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="isConnected && !loading && myCards.length > 0 && allSettled && totalRate === 0" class="hint">
        {{ t("cards.nothingPending") }}
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">

import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { type Address, maxUint256 } from "viem";

import { cardAbi, erc20Abi, feeRouterAbi, vaultAbi } from "../abi";
import { CARD_ADDRESS, FEE_ROUTER, VAULTS, CHAIN } from "../config";
import { planApyOf } from "../config/pools";
import { useWallet } from "../composables/useWallet";
import { useI18n } from "../i18n";
import { publicClient, siteClient, withTimeout } from "../lib/clients";
import { errorMessage } from "../lib/errors";
import { formatAmount } from "../lib/format";

interface TierRow {
  id: number;
  price: bigint;
  weight: number;
  maxSupply: number;
  minted: number;
}

interface RewardToken {
  address: Address;
  symbol: string;
  decimals: number;
  /** 历史累计注入 */
  funded: bigint;
  /** 当前还留在合约里的量（待分配 + 待领取） */
  pooled: bigint;
}

interface MyCard {
  tokenId: bigint;
  weight: number;
  pending: bigint[];
  claimed: bigint[];
}

const { account, isConnected, walletClient } = useWallet();
const { t } = useI18n();

const tiers = ref<TierRow[]>([]);
const rewards = ref<RewardToken[]>([]);
const myCards = ref<MyCard[]>([]);
const decimals = ref(18);
/** 买卡用的代币（WETH）；铸造前需要先 approve 给卡合约 */
const paymentToken = ref<Address>();
/** 当前已授权给卡合约的额度，null = 还没读到 */
const allowance = ref<bigint | null>(null);
/** tierId → 链上 tokenURI 里的 SVG（data:image/svg+xml;base64,...） */
const tierArt = ref<Record<number, string>>({});
const cardShareBps = ref<number | null>(null);
/** 链上实际已售出的权重总和（与分红的分配分母一致） */
const mintedWeight = ref(0n);
const busy = ref(false);
const busyLabel = ref("");
/** 正在处理哪一档的铸造，用来把「授权中…」只显在那一张卡上 */
const busyTierId = ref<number | null>(null);
const loading = ref(false);
const error = ref("");
const notice = ref("");

const WETH = "0x4200000000000000000000000000000000000006" as Address;
/** 留一点 ETH 付 gas，不然会把 gas 也 wrap 进去 */
const GAS_RESERVE = 500_000_000_000_000n;
/** 钱包里的支付代币（WETH）余额 */
const payBalance = ref(0n);
/** 钱包里的原生 ETH 余额：卡只收 WETH，只有 ETH 时要先 wrap */
const ethBalance = ref(0n);
/** 余额是否已经读到：没读到之前不要把按钮误判成「余额不足」 */
const balancesReady = ref(false);

const isWethPayment = computed(() => paymentToken.value?.toLowerCase() === WETH.toLowerCase());

/** 可用于 wrap 的 ETH（扣除 gas 预留） */
const spendableEth = computed(() => (ethBalance.value > GAS_RESERVE ? ethBalance.value - GAS_RESERVE : 0n));

/** 这一档买不买得起：WETH 余额 + （WETH 支付时）可 wrap 的 ETH */
function canAfford(tier: TierRow): boolean {
  if (!isConnected.value || !balancesReady.value) return true;
  return payBalance.value + (isWethPayment.value ? spendableEth.value : 0n) >= tier.price;
}

/** 这一档是否需要先授权给 zap（只有「用钱包里的 WETH 付款」时才需要） */
function needsApproval(tier: TierRow): boolean {
  if (!balancesReady.value) return false;
  if (!isWethPayment.value) return allowance.value !== null && allowance.value < tier.price;
  const tokenPortion = tier.price > payBalance.value ? tier.price - payBalance.value : 0n;
  if (tokenPortion === 0n) return false;
  return allowance.value !== null && allowance.value < tokenPortion;
}

/** 至少有一档需要先 wrap 才能买 */
const needWrap = computed(
  () =>
    balancesReady.value &&
    isWethPayment.value &&
    spendableEth.value > 0n &&
    tiers.value.some((tier) => payBalance.value < tier.price),
);

async function loadWalletBalances(): Promise<void> {
  const owner = account.value;
  const token = paymentToken.value;
  if (!owner) {
    payBalance.value = 0n;
    ethBalance.value = 0n;
    balancesReady.value = true;
    return;
  }
  try {
    const [tokenBalance, native] = await Promise.all([
      token
        ? publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner] })
        : Promise.resolve(0n as bigint),
      publicClient.getBalance({ address: owner }),
    ]);
    payBalance.value = tokenBalance;
    ethBalance.value = native;
    balancesReady.value = true;
  } catch {
    // 读不到就沿用上一次的数值，不阻塞其它流程
  }
}

const fmt = (value: bigint) => formatAmount(value, decimals.value, 4);

/** 三档全部售罄时的总份数（weight x maxSupply 之和） */
const totalWeight = computed(() => tiers.value.reduce((sum, tier) => sum + tier.weight * tier.maxSupply, 0));

const pctOf = (value: number) => `${(value * 100).toFixed(value * 100 >= 10 ? 0 : 1)}%`;

function hasPending(card: MyCard): boolean {
  return card.pending.some((amount) => amount > 0n);
}

/** 名下所有卡的待领都是 0 */
const allSettled = computed(() => myCards.value.every((card) => !hasPending(card)));

/** 全部卡片每秒能分到的量（用于判断是否真的有收益在跑） */
const totalRate = computed(() =>
  rewards.value.reduce((sum, reward) => sum + ratePerWeight(reward) * Number(mintedWeight.value), 0),
);

const feeBps = ref<number | null>(null);
const feeLabel = computed(() => (feeBps.value === null ? "10%" : `${(feeBps.value / 100).toFixed(2)}%`));
const feeShare = computed(() => (feeBps.value === null ? 0.1 : feeBps.value / 10_000));
const cardShare = computed(() => (cardShareBps.value === null ? 0.6 : cardShareBps.value / 10_000));

/** 铸造进度（百分比字符串） */
function progress(tier: TierRow): string {
  if (tier.maxSupply === 0) return "0%";
  return `${Math.min(100, (tier.minted / tier.maxSupply) * 100).toFixed(1)}%`;
}

/* ------------------------------------------------------------------
 * 待领的本地实时推算
 * 拿到「金库规模 + 金库年化 + 绩效费 + 卡池份额 + 卡权重」就能算出
 * 每秒新增多少，前端自己走，不用靠轮询。链上结算时再把基准对齐。
 * ------------------------------------------------------------------ */
const SECONDS_PER_YEAR = 31_557_600;

/**
 * 卡页只需要「金库规模 + 金库年化」两件事：
 * - 规模：每个金库一次 totalAssets（不是整张池子表）
 * - 年化：直接用计划表（配比=风险归一化后，它就是实际加权年化）
 * 之前这里挂了两个 useVaultData，光首屏就多出近百个 eth_call，页面 3 秒才出卡。
 */
const vaultSize = ref<Record<string, bigint>>({});

async function loadVaultSizes(): Promise<void> {
  await Promise.all(
    VAULTS.map(async (vault) => {
      try {
        vaultSize.value[vault.key] = await publicClient.readContract({
          address: vault.address,
          abi: vaultAbi,
          functionName: "totalAssets",
        });
      } catch {
        // 读不到就沿用上一次的数值，不阻塞卡面渲染
      }
    }),
  );
}

/** 分红资产 → 金库 key */
function vaultKeyOf(reward: RewardToken): string | undefined {
  const symbol = reward.symbol.toUpperCase();
  if (symbol.includes("WETH")) return "weth";
  if (symbol.includes("USDC")) return "usdc";
  return undefined;
}

/** 每 1 份权重每秒能分到的该资产数量 */
function ratePerWeight(reward: RewardToken): number {
  const key = vaultKeyOf(reward);
  if (!key) return 0;
  const apy = planApyOf(key);
  const total = Number(vaultSize.value[key] ?? 0n) / 10 ** reward.decimals;
  const weight = Number(mintedWeight.value);
  if (apy <= 0 || total <= 0 || weight <= 0) return 0;
  return (total * apy * feeShare.value * cardShare.value) / weight / SECONDS_PER_YEAR;
}

interface PendingAnchor {
  /** 基准时间（毫秒，链上时钟） */
  at: number;
  /** 基准金额（已换算成代币单位） */
  base: number;
}

const anchors = new Map<string, PendingAnchor>();

/**
 * 时钟基准一律取链上：本地只负责在两次采样之间插值。
 * chainSkewMs = 最新区块时间戳 - 本地时刻，用它把 Date.now() 校正成「链上现在」。
 * 这样用户机器时间不准（时区/手动改表/漂移）也不会让待领算错或倒退。
 */
const chainSkewMs = ref(0);

function chainNow(): number {
  return Date.now() + chainSkewMs.value;
}

const nowMs = ref(chainNow());

/** 从最新区块取时间戳，刷新本地与链上的时钟偏差 */
async function syncChainClock(): Promise<void> {
  try {
    const block = await publicClient.getBlock({ blockTag: "latest" });
    const skew = Number(block.timestamp) * 1000 - Date.now();
    const drift = Math.abs(skew - chainSkewMs.value);
    chainSkewMs.value = skew;
    if (drift > 1_000 && anchors.size > 0) {
      // 本地时钟和链上差得多：旧锛点的时间基准已不可信，
      // 丢掩后由随后的 refreshPending 用链上数据重建
      anchors.clear();
      nowMs.value = chainNow();
    }
  } catch {
    // 取不到就沿用上一次的偏差，不要退回本地裸时钟
  }
}

/** 已确认金额 + 速率 × 已过时间；链上数字变大（新注入）时重新锚定，绝不倒回 */
function displayPending(card: MyCard, index: number): bigint {
  const reward = rewards.value[index];
  if (!reward) return 0n;

  const chainPending = card.pending?.[index] ?? 0n;
  // 卡池里没钱、或这张卡链上一分未结算，都不推算：
  // 推算值不可领，显示了只会让人点「领取」然后发现没反应。
  if (reward.pooled === 0n || chainPending === 0n) return chainPending;

  const scale = 10 ** reward.decimals;
  const chain = Number(chainPending) / scale;
  const key = `${card.tokenId}-${reward.address}`;
  const at = nowMs.value;

  let anchor = anchors.get(key);
  if (!anchor || chain > anchor.base + 1e-18) {
    anchor = { at, base: chain };
    anchors.set(key, anchor);
  }

  const rate = ratePerWeight(reward) * card.weight;
  // 时钟校正可能让 nowMs 回跳，夹住避免显示倒退
  const elapsed = Math.max(0, at - anchor.at);
  const grown = anchor.base + (rate * elapsed) / 1000;
  const value = BigInt(Math.floor(grown * scale));
  // 最多只能领到池子里现有的量
  return value > reward.pooled ? reward.pooled : value;
}

/** 表格行：待领按本地推算展开，其余字段沿用链上值 */
const liveRows = computed(() =>
  myCards.value.map((card) => ({
    tokenId: card.tokenId,
    weight: card.weight,
    claimed: card.claimed,
    claimable: hasPending(card),
    cells: rewards.value.map((reward, index) => {
      const value = displayPending(card, index);
      return { value, text: formatAmount(value, reward.decimals, liveDigits(value, reward.decimals)) };
    }),
  })),
);

/** 有任何一张卡在链上有已结算的待领 */
const hasClaimable = computed(() => liveRows.value.some((row) => row.claimable));

/** 卡池里一个子儿都没有（还没注入过收益）：此时没有任何东西可领 */
const cardPoolEmpty = computed(() => rewards.value.length > 0 && rewards.value.every((reward) => reward.pooled === 0n));

/** 金额很小时给更多小数位，否则看不到每秒的变化 */
function liveDigits(value: bigint, tokenDecimals: number): number {
  if (tokenDecimals <= 6) return tokenDecimals;
  const unit = 10n ** BigInt(tokenDecimals);
  if (value < unit / 1_000_000n) return Math.min(tokenDecimals, 14);
  if (value < unit / 1_000n) return Math.min(tokenDecimals, 12);
  if (value < unit / 100n) return Math.min(tokenDecimals, 9);
  if (value < unit) return Math.min(tokenDecimals, 6);
  return Math.min(tokenDecimals, 4);
}

/** 卡面本地缓存：同一张卡同地址的 SVG 是固定的，没必要每次刷新都重读三张 ~9KB 的串 */
const ART_CACHE_VERSION = 1;

function artCacheKey(card: Address): string {
  return `agic:tier-art:${CHAIN.id}:${card.toLowerCase()}:v${ART_CACHE_VERSION}`;
}

function readArtCache(card: Address): Record<number, string> | null {
  try {
    const raw = localStorage.getItem(artCacheKey(card));
    if (!raw) return null;
    const art = JSON.parse(raw) as Record<string, string>;
    const out: Record<number, string> = {};
    for (const [tierId, image] of Object.entries(art)) {
      if (typeof image === "string" && image.length > 0) out[Number(tierId)] = image;
    }
    return Object.keys(out).length === 0 ? null : out;
  } catch {
    return null;
  }
}

function writeArtCache(card: Address, art: Record<number, string>): void {
  try {
    localStorage.setItem(artCacheKey(card), JSON.stringify(art));
  } catch {
    // 隐私模式/配额已满：只是下次再读一次链，不影响功能
  }
}

/** 每档直接读链上生成的卡面（不需要先铸造，也没有第二套备用卡面） */
async function loadTierArt(card: Address): Promise<void> {
  const cached = readArtCache(card);
  if (cached) {
    tierArt.value = cached;
    return;
  }

  const art: Record<number, string> = {};
  await Promise.all(
    tiers.value.map(async (tier) => {
      try {
        const image = await publicClient.readContract({
          address: card,
          abi: cardAbi,
          functionName: "tierImage",
          args: [tier.id],
        });
        if (image) art[tier.id] = image;
      } catch {
        // 单档读取失败就留空，不影响其它档位
      }
    }),
  );
  tierArt.value = art;
  if (Object.keys(art).length > 0) writeArtCache(card, art);
}

async function loadRewards(card: Address): Promise<void> {
  const tokens = (await publicClient.readContract({
    address: card,
    abi: cardAbi,
    functionName: "rewardTokens",
  })) as Address[];

  // 每个币的四次读并行发出，不要一个币一个往返
  rewards.value = await Promise.all(
    tokens.map(async (token) => {
      const [symbol, tokenDecimals, totalFunded, pooled] = await Promise.all([
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
        publicClient.readContract({ address: card, abi: cardAbi, functionName: "totalFunded", args: [token] }),
        publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [card] }),
      ]);
      return {
        address: token,
        symbol: String(symbol),
        decimals: Number(tokenDecimals),
        funded: totalFunded,
        pooled,
      } satisfies RewardToken;
    }),
  );
}

async function loadInner(card: Address): Promise<void> {
  const [token, length, issuedWeight] = await Promise.all([
    publicClient.readContract({ address: card, abi: cardAbi, functionName: "paymentToken" }),
    publicClient.readContract({ address: card, abi: cardAbi, functionName: "tiersLength" }),
    publicClient.readContract({ address: card, abi: cardAbi, functionName: "totalWeight" }),
  ]);
  mintedWeight.value = issuedWeight;
  paymentToken.value = token;

  // 支付代币精度和三档信息全部并行拿，不要一个 tier 一个往返
  const [tokenDecimals, rows] = await Promise.all([
    publicClient.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
    Promise.all(
      Array.from({ length: Number(length) }, async (_, i) => {
        const info = await publicClient.readContract({
          address: card,
          abi: cardAbi,
          functionName: "tierInfo",
          args: [i],
        });
        return {
          id: i,
          price: info.price,
          weight: info.weight,
          maxSupply: info.maxSupply,
          minted: info.minted,
        } satisfies TierRow;
      }),
    ),
  ]);
  decimals.value = tokenDecimals;
  tiers.value = rows;

  // 授权、分红币、卡面互不依赖，并行拉；卡面命中本地缓存时几乎零耗时
  await Promise.all([loadAllowance(), loadRewards(card), loadTierArt(card)]);
}

/** 只重读待领与累计注入，用于每 2 秒的轻量刷新 */
async function refreshPending(card?: Address): Promise<void> {
  const target = card ?? CARD_ADDRESS;
  const user = account.value;
  if (!target) return;

  mintedWeight.value = await publicClient.readContract({
    address: target,
    abi: cardAbi,
    functionName: "totalWeight",
  });

  // 两个分红币并行刷，不要一个币一个往返
  await Promise.all(
    rewards.value.map(async (reward) => {
      const [fundedAmount, pooled] = await Promise.all([
        publicClient.readContract({
          address: target,
          abi: cardAbi,
          functionName: "totalFunded",
          args: [reward.address],
        }),
        publicClient.readContract({
          address: reward.address,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [target],
        }),
      ]);
      reward.funded = fundedAmount;
      reward.pooled = pooled;
    }),
  );

  if (!user || myCards.value.length === 0) return;

  // 卡片 × 分红币的待领全部并行：串行会在多张卡时把耗时成倍放大
  myCards.value = await Promise.all(
    myCards.value.map(async (item) => {
      const pending = await Promise.all(
        rewards.value.map((reward) =>
          publicClient.readContract({
            address: target,
            abi: cardAbi,
            functionName: "pendingOf",
            args: [item.tokenId, reward.address],
          }),
        ),
      );
      return { ...item, pending };
    }),
  );
}

/** 加载我的卡片列表（新铸造/转移后调用） */
async function loadMyCards(card: Address): Promise<void> {
  const owner = account.value;
  if (!owner) {
    myCards.value = [];
    return;
  }
  const balance = await publicClient.readContract({
    address: card,
    abi: cardAbi,
    functionName: "balanceOf",
    args: [owner],
  });

  // 每张卡自己一条链，卡与卡之间并行；同一张卡内的待领/已领也并行
  myCards.value = await Promise.all(
    Array.from({ length: Number(balance) }, async (_, i) => {
      const tokenId = await publicClient.readContract({
        address: card,
        abi: cardAbi,
        functionName: "tokenOfOwnerByIndex",
        args: [owner, BigInt(i)],
      });
      const [tierId, cells] = await Promise.all([
        publicClient.readContract({ address: card, abi: cardAbi, functionName: "tierOf", args: [tokenId] }),
        Promise.all(
          rewards.value.map(async (reward) => {
            const [amount, claimedSoFar] = await Promise.all([
              publicClient.readContract({
                address: card,
                abi: cardAbi,
                functionName: "pendingOf",
                args: [tokenId, reward.address],
              }),
              publicClient.readContract({
                address: card,
                abi: cardAbi,
                functionName: "claimedAmount",
                args: [tokenId, reward.address],
              }),
            ]);
            return { pending: amount, claimed: claimedSoFar };
          }),
        ),
      ]);
      return {
        tokenId,
        weight: tiers.value[tierId]?.weight ?? 0,
        pending: cells.map((cell) => cell.pending),
        claimed: cells.map((cell) => cell.claimed),
      } satisfies MyCard;
    }),
  );
}

async function load(): Promise<void> {
  const card = CARD_ADDRESS;
  if (!card) return;

  loading.value = true;
  error.value = "";
  try {
    // 文案用的费率/路由占比与主数据无关，一起发出去，不占关键路径
    const side = Promise.all([loadFee(), loadRouter()]);
    // 时钟对齐只影响待领插值的锚点，不必阻塞主数据；两者同时开始
    const clock = withTimeout(syncChainClock(), 5_000).catch(() => undefined);
    await Promise.all([clock, withTimeout(loadInner(card), 8_000)]);
    // paymentToken 到这个时候才知道，余额读要放在它后面
    const balances = loadWalletBalances();
    await loadMyCards(card);
    await Promise.all([side, balances]);
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    loading.value = false;
  }
}

/** 读分红路由的卡池占比，只用于文案说明 */
async function loadRouter(): Promise<void> {
  if (!FEE_ROUTER) return;
  try {
    const count = await publicClient.readContract({
      address: FEE_ROUTER,
      abi: feeRouterAbi,
      functionName: "venueCount",
    });
    if (Number(count) > 0) {
      const venue = await publicClient.readContract({
        address: FEE_ROUTER,
        abi: feeRouterAbi,
        functionName: "venueAt",
        args: [0n],
      });
      cardShareBps.value = Number(venue.cardShareBps);
    }
  } catch {
    cardShareBps.value = null;
  }
}

/** 读 WETH 金库的绩效费，只用于文案说明 */
async function loadFee(): Promise<void> {
  const weth = VAULTS.find((vault) => vault.key === "weth") ?? VAULTS[0];
  if (!weth) return;
  try {
    const bps = await publicClient.readContract({
      address: weth.address,
      abi: vaultAbi,
      functionName: "performanceFeeBps",
    });
    feeBps.value = Number(bps);
  } catch {
    feeBps.value = null;
  }
}

/**
 * 不再靠轮询让数字动：显示值由链上时钟推进（250ms 一帧），
 * 链上只做低频校准（30s）：同时刷新待领金额和时钟偏差。
 */
const pollTimer = setInterval(() => {
  void (async () => {
    await syncChainClock();
    if (!loading.value && CARD_ADDRESS) await refreshPending();
  })();
}, 30_000);

const clockTimer = setInterval(() => {
  nowMs.value = chainNow();
}, 250);

const vaultTimer = setInterval(() => {
  void loadVaultSizes();
}, 60_000);

onBeforeUnmount(() => {
  clearInterval(pollTimer);
  clearInterval(clockTimer);
  clearInterval(vaultTimer);
});

async function mint(tierId: number): Promise<void> {
  if (!isConnected.value || !walletClient() || !account.value || !CARD_ADDRESS) return;
  const tier = tiers.value[tierId];
  if (!tier) return;

  busy.value = true;
  busyTierId.value = tierId;
  error.value = "";
  notice.value = "";
  busyLabel.value = "";
  try {
    if (!CARD_ADDRESS) throw new Error(t("cards.notConfigured"));

    // 卡合约自带 payable mint：msg.value 先 wrap、差额再从钱包拉 WETH，
    // 所以 wrap / approve / mint 最多两笔（全用 ETH 时一笔，且不需要授权）。
    const ethPortion = tier.price > payBalance.value ? tier.price - payBalance.value : 0n;
    if (ethPortion > spendableEth.value) throw new Error(t("actions.insufficientEth"));
    const tokenPortion = tier.price - ethPortion;

    if (tokenPortion > 0n && paymentToken.value) {
      allowance.value = await publicClient.readContract({
        address: paymentToken.value,
        abi: erc20Abi,
        functionName: "allowance",
        args: [account.value, CARD_ADDRESS],
      });
      if (allowance.value < tokenPortion) {
        busyLabel.value = t("cards.approving");
        const approveHash = await walletClient().writeContract({
          account: account.value,
          chain: CHAIN,
          address: paymentToken.value,
          abi: erc20Abi,
          functionName: "approve",
          args: [CARD_ADDRESS, maxUint256],
        });
        await publicClient.waitForTransactionReceipt({ hash: approveHash });
        allowance.value = maxUint256;
        busyLabel.value = "";
      }
    }

    // 售罄 / 余额不足这类问题会在链上直接 revert，不会把钱包当成
    // 「高 gas 的不可能交易」塞进队列堵住 nonce。
    const hash = await walletClient().writeContract({
      account: account.value,
      chain: CHAIN,
      address: CARD_ADDRESS,
      abi: cardAbi,
      functionName: "mint",
      args: [tierId],
      ...(ethPortion > 0n ? { value: ethPortion } : {}),
    });
    await publicClient.waitForTransactionReceipt({ hash });
    await load();
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    busy.value = false;
    busyLabel.value = "";
    busyTierId.value = null;
  }
}

/** 读一次授权额度（给 zap 的），用来决定按钮显示「铸造」还是「授权并铸造」 */
async function loadAllowance(): Promise<void> {
  const owner = account.value;
  const token = paymentToken.value;
  if (!owner || !token || !CARD_ADDRESS) {
    allowance.value = null;
    return;
  }
  try {
    allowance.value = await publicClient.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "allowance",
      args: [owner, CARD_ADDRESS],
    });
  } catch {
    allowance.value = null;
  }
}

/**
 * 一键领取：合约里的 claimAllTokens 一次交易领完名下所有卡。
 * 只把链上已结算（pendingOf > 0）的卡放进去，否则会因为总额为 0 而 revert。
 */
async function claimEverything(): Promise<void> {
  const card = CARD_ADDRESS;
  const owner = account.value;
  if (!card || !owner || !isConnected.value || myCards.value.length === 0) return;

  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const settled: bigint[] = [];
    for (const item of myCards.value) {
      const amounts = await Promise.all(
        rewards.value.map((reward) =>
          publicClient.readContract({
            address: card,
            abi: cardAbi,
            functionName: "pendingOf",
            args: [item.tokenId, reward.address],
          }),
        ),
      );
      if (amounts.some((amount) => amount > 0n)) settled.push(item.tokenId);
    }

    if (settled.length === 0) {
      notice.value = t("cards.claimNotSettled");
      return;
    }

    // 预检模拟固定用本站节点：它一定在正确的链上，不受钱包节点能力差异影响
    const { request } = await siteClient.simulateContract({
      address: card,
      abi: cardAbi,
      functionName: "claimAllTokens",
      args: [settled],
      account: owner,
      chain: CHAIN,
    });
    const hash = await walletClient().writeContract(request);
    await publicClient.waitForTransactionReceipt({ hash });

    anchors.clear();
    await load();
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    busy.value = false;
  }
}

async function claimAll(tokenId: bigint): Promise<void> {
  if (!isConnected.value || !walletClient() || !account.value || !CARD_ADDRESS) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    // 先看链上有没有已结算的部分：页面上还在跳的部分可能刚累计出来、尚未入账，
    // 那种情况下发交易只会 revert，直接给提示更好。
    const card = CARD_ADDRESS;
    const settled = await Promise.all(
      rewards.value.map((reward) =>
        publicClient.readContract({
          address: card,
          abi: cardAbi,
          functionName: "pendingOf",
          args: [tokenId, reward.address],
        }),
      ),
    );
    if (!settled.some((amount) => amount > 0n)) {
      notice.value = t("cards.claimNotSettled");
      return;
    }

    const { request } = await publicClient.simulateContract({
      address: CARD_ADDRESS,
      abi: cardAbi,
      functionName: "claimAll",
      args: [tokenId],
      account: account.value,
      chain: CHAIN,
    });
    const hash = await walletClient().writeContract(request);
    await publicClient.waitForTransactionReceipt({ hash });
    anchors.clear();
    await load();
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void load();
  void loadVaultSizes();
});
watch(() => account.value, load);
</script>
