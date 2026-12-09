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
        <!-- 只有一张卡时，这个按钮和行内「领取本卡」是同一个动作，不重复展示 -->
        <button
          v-if="myCards.length > 1"
          class="btn tiny"
          :disabled="busy"
          @click="claimEverything()"
        >
          {{ t("cards.claimEverything") }}
        </button>
      </div>
      <p v-if="!isConnected" class="hint">{{ t("cards.connectFirst") }}</p>
      <p v-else-if="loading" class="hint">{{ t("actions.loading") }}</p>
      <p v-else-if="myCards.length === 0" class="hint">{{ t("cards.noCards") }}</p>
      <p v-else class="hint hint--tight">{{ t("cards.pendingLive") }}</p>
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
                <button class="btn tiny" :disabled="busy" @click="claimAll(row.tokenId)">
                  {{ t("cards.claimAll") }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">

import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { type Address, type ContractFunctionParameters, maxUint256 } from "viem";

import { cardAbi, erc20Abi, feeRouterAbi, vaultAbi } from "../abi";
import { CARD_ADDRESS, FEE_ROUTER, VAULTS, CHAIN, tokenMeta } from "../config";
import { useWallet } from "../composables/useWallet";
import { useI18n } from "../i18n";
import { publicClient, withTimeout } from "../lib/clients";
import { errorMessage } from "../lib/errors";
import { formatAmount } from "../lib/format";
import { addrAt, at, batchRead, bigAt, numAt } from "../lib/multicall";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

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

const fmt = (value: bigint) => formatAmount(value, decimals.value, 4);

/** 三档全部售罄时的总份数（weight x maxSupply 之和） */
const totalWeight = computed(() => tiers.value.reduce((sum, tier) => sum + tier.weight * tier.maxSupply, 0));

const pctOf = (value: number) => `${(value * 100).toFixed(value * 100 >= 10 ? 0 : 1)}%`;

function hasPending(card: MyCard): boolean {
  return card.pending.some((amount) => amount > 0n);
}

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
 * 待领的本地实时滚动
 * 速率只取「链上 accPerWeight 的实测增量」——卡池的钱是金库结算时才注入一笔，
 * 用「金库年化 × 绩效费」去估会长期跑偏（卡页显示的数字和领到手的不一致）。
 * 拿到基准后前端自己走，链上结算时再把基准对齐。
 * ------------------------------------------------------------------ */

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

/**
 * 每 1 份权重每秒的**实测**增量。
 *
 * 卡池的钱是「金库结算收益时才注入一笔」，所以真实速度只能从
 * `accPerWeight` 的增长看出来；用「估值 × 绩效费」估算会长期跑偏，
 * 于是卡页显示的数字和领到手（记录里）的数字对不上。
 * 这里取首次采样到现在的长期平均，既能一直滚动，又不会因为单次结算而跳。
 */
function measuredRatePerWeight(reward: RewardToken): number | null {
  const sample = accSamples.get(reward.address.toLowerCase());
  if (!sample) return null;
  const seconds = (sample.lastAt - sample.firstAt) / 1000;
  if (seconds < 6) return null;
  const delta = Number(sample.last - sample.first);
  if (delta <= 0) return 0;
  return delta / 1e18 / seconds;
}

/** 已确认金额 + 速率 × 已过时间；链上数字变大（新注入）时重新锚定，绝不倒回 */
function displayPending(card: MyCard, index: number): bigint {
  const reward = rewards.value[index];
  if (!reward) return 0n;

  const scale = 10 ** reward.decimals;
  const chain = Number(card.pending?.[index] ?? 0n) / scale;
  const key = `${card.tokenId}-${reward.address}`;
  const at = nowMs.value;

  let anchor = anchors.get(key);
  if (!anchor || chain > anchor.base + 1e-18) {
    anchor = { at, base: chain };
    anchors.set(key, anchor);
  }

  // 只用实测速率：还没采到时数字就停在链上值，不编造增长
  const rate = (measuredRatePerWeight(reward) ?? 0) * card.weight;
  // 时钟校正可能让 nowMs 回跳，夹住避免显示倒退
  const elapsed = Math.max(0, at - anchor.at);
  const grown = anchor.base + (rate * elapsed) / 1000;
  return BigInt(Math.floor(grown * scale));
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

/** 名下的卡数量：loadInner 顺手读出来，给 loadMyCards 用（不必再单独问一次） */
const ownedCount = ref(0n);

/** accPerWeight 采样：用来把「估算速率」换成实测速率，见 measuredRatePerWeight */
const accSamples = new Map<string, { first: bigint; firstAt: number; last: bigint; lastAt: number }>();

function sampleAcc(token: Address, acc: bigint): void {
  const key = token.toLowerCase();
  const atMs = chainNow();
  const prev = accSamples.get(key);
  if (!prev) {
    accSamples.set(key, { first: acc, firstAt: atMs, last: acc, lastAt: atMs });
    return;
  }
  accSamples.set(key, { ...prev, last: acc, lastAt: atMs });
}

/**
 * 卡片页的一次性加载：**两次 multicall**。
 * ① 卡片配置（支付币、档位数、已铸权重、分红币列表）
 * ② 档位详情 + 每个分红币的累计/池内余额/累计每份分红 + 授权 + 我的余额 + 文案用的费率占比 + 金库规模
 * 原来这些是二十多个独立 eth_call，排队要等好几个往返。
 */
async function loadInner(card: Address): Promise<void> {
  const owner = account.value;

  const head = await batchRead([
    { address: card, abi: cardAbi, functionName: "paymentToken" },
    { address: card, abi: cardAbi, functionName: "tiersLength" },
    { address: card, abi: cardAbi, functionName: "totalWeight" },
    { address: card, abi: cardAbi, functionName: "rewardTokens" },
  ]);

  const token = addrAt(head, 0);
  if (!token) throw new Error(t("cards.notConfigured"));
  const length = Number(bigAt(head, 1));
  const tokens = at<Address[]>(head, 3) ?? [];
  const payMeta = tokenMeta(token);

  paymentToken.value = token;
  mintedWeight.value = bigAt(head, 2);
  decimals.value = payMeta?.decimals ?? 18;

  const calls: ContractFunctionParameters[] = [];
  const add = (call: ContractFunctionParameters) => {
    calls.push(call);
    return calls.length - 1;
  };

  const tierIndex = Array.from({ length }, (_, i) =>
    add({ address: card, abi: cardAbi, functionName: "tierInfo", args: [BigInt(i)] }),
  );

  const rewardIndex = tokens.map((reward) => ({
    token: reward,
    funded: add({ address: card, abi: cardAbi, functionName: "totalFunded", args: [reward] }),
    pooled: add({ address: reward, abi: erc20Abi, functionName: "balanceOf", args: [card] }),
    acc: add({ address: card, abi: cardAbi, functionName: "accPerWeight", args: [reward] }),
  }));

  const who = owner ?? ZERO_ADDRESS;
  const allowanceIndex = add({ address: token, abi: erc20Abi, functionName: "allowance", args: [who, card] });
  const payBalanceIndex = add({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [who] });
  const ownedIndex = add({ address: card, abi: cardAbi, functionName: "balanceOf", args: [who] });

  const wethVault = VAULTS.find((vault) => vault.key === "weth") ?? VAULTS[0];
  const feeIndex = wethVault
    ? add({ address: wethVault.address, abi: vaultAbi, functionName: "performanceFeeBps" })
    : -1;
  const venueCountIndex = FEE_ROUTER
    ? add({ address: FEE_ROUTER, abi: feeRouterAbi, functionName: "venueCount" })
    : -1;
  const venueIndex = FEE_ROUTER ? add({ address: FEE_ROUTER, abi: feeRouterAbi, functionName: "venueAt", args: [0n] }) : -1;

  // 支付币种不在本地表里时补一个精度读，避免把价格按 18 位解释
  const payDecimalsIndex = payMeta ? -1 : add({ address: token, abi: erc20Abi, functionName: "decimals" });

  const body = await batchRead(calls);

  if (payDecimalsIndex >= 0) decimals.value = at<number>(body, payDecimalsIndex) ?? 18;

  tiers.value = tierIndex.map((index, i) => {
    const info = at<{ price: bigint; weight: number; maxSupply: number; minted: number }>(body, index);
    return {
      id: i,
      price: info?.price ?? 0n,
      weight: Number(info?.weight ?? 0),
      maxSupply: Number(info?.maxSupply ?? 0),
      minted: Number(info?.minted ?? 0),
    } satisfies TierRow;
  });

  rewards.value = rewardIndex.map((entry) => {
    const meta = tokenMeta(entry.token);
    sampleAcc(entry.token, bigAt(body, entry.acc));
    return {
      address: entry.token,
      symbol: meta?.symbol ?? "",
      decimals: meta?.decimals ?? 18,
      funded: bigAt(body, entry.funded),
      pooled: bigAt(body, entry.pooled),
    } satisfies RewardToken;
  });

  if (owner) {
    allowance.value = bigAt(body, allowanceIndex);
    payBalance.value = bigAt(body, payBalanceIndex);
  } else {
    allowance.value = null;
    payBalance.value = 0n;
    ethBalance.value = 0n;
  }
  balancesReady.value = true;
  ownedCount.value = owner ? bigAt(body, ownedIndex) : 0n;

  if (feeIndex >= 0) feeBps.value = numAt(body, feeIndex);

  if (venueCountIndex >= 0 && venueIndex >= 0) {
    const count = numAt(body, venueCountIndex);
    const venue = at<{ cardShareBps: number }>(body, venueIndex);
    cardShareBps.value = count > 0 && venue ? Number(venue.cardShareBps) : null;
  }
}

/** 只重读待领与累计注入（一次 multicall），每 8 秒校准一次 */
async function refreshPending(card?: Address): Promise<void> {
  const target = card ?? CARD_ADDRESS;
  const user = account.value;
  if (!target) return;

  const calls: ContractFunctionParameters[] = [
    { address: target, abi: cardAbi, functionName: "totalWeight" },
  ];
  const add = (call: ContractFunctionParameters) => {
    calls.push(call);
    return calls.length - 1;
  };

  const rewardIndex = rewards.value.map((reward) => ({
    token: reward.address,
    funded: add({ address: target, abi: cardAbi, functionName: "totalFunded", args: [reward.address] }),
    pooled: add({ address: reward.address, abi: erc20Abi, functionName: "balanceOf", args: [target] }),
    acc: add({ address: target, abi: cardAbi, functionName: "accPerWeight", args: [reward.address] }),
  }));

  const cardIndex = myCards.value.map((item) => ({
    pending: rewards.value.map((reward) =>
      add({ address: target, abi: cardAbi, functionName: "pendingOf", args: [item.tokenId, reward.address] }),
    ),
  }));

  const slots = await batchRead(calls);
  mintedWeight.value = bigAt(slots, 0);

  rewards.value = rewards.value.map((reward, i) => {
    const entry = rewardIndex[i];
    if (!entry) return reward;
    sampleAcc(entry.token, bigAt(slots, entry.acc));
    return { ...reward, funded: bigAt(slots, entry.funded), pooled: bigAt(slots, entry.pooled) };
  });

  if (!user || myCards.value.length === 0) return;
  myCards.value = myCards.value.map((item, i) => {
    const entry = cardIndex[i];
    if (!entry) return item;
    return { ...item, pending: entry.pending.map((index) => bigAt(slots, index)) };
  });
}

/** 加载我的卡片列表（新铸造/转移后调用）：卡 id 一次，卡详情再一次 */
async function loadMyCards(card: Address): Promise<void> {
  const owner = account.value;
  const count = Number(ownedCount.value);
  if (!owner || count === 0) {
    myCards.value = [];
    return;
  }

  const ids = await batchRead(
    Array.from({ length: count }, (_, i) => ({
      address: card,
      abi: cardAbi,
      functionName: "tokenOfOwnerByIndex" as const,
      args: [owner, BigInt(i)] as const,
    })),
  );
  const tokenIds: bigint[] = [];
  for (let i = 0; i < count; i += 1) {
    const tokenId = at<bigint>(ids, i);
    if (typeof tokenId === "bigint") tokenIds.push(tokenId);
  }
  if (tokenIds.length === 0) {
    myCards.value = [];
    return;
  }

  const calls: ContractFunctionParameters[] = [];
  const add = (call: ContractFunctionParameters) => {
    calls.push(call);
    return calls.length - 1;
  };
  const plan = tokenIds.map((tokenId) => ({
    tokenId,
    tier: add({ address: card, abi: cardAbi, functionName: "tierOf", args: [tokenId] }),
    cells: rewards.value.map((reward) => ({
      pending: add({ address: card, abi: cardAbi, functionName: "pendingOf", args: [tokenId, reward.address] }),
      claimed: add({ address: card, abi: cardAbi, functionName: "claimedAmount", args: [tokenId, reward.address] }),
    })),
  }));

  const slots = await batchRead(calls);
  myCards.value = plan.map((entry) => {
    const tierId = numAt(slots, entry.tier);
    return {
      tokenId: entry.tokenId,
      weight: tiers.value[tierId]?.weight ?? 0,
      pending: entry.cells.map((cell) => bigAt(slots, cell.pending)),
      claimed: entry.cells.map((cell) => bigAt(slots, cell.claimed)),
    } satisfies MyCard;
  });
}

async function load(): Promise<void> {
  const card = CARD_ADDRESS;
  if (!card) return;

  loading.value = true;
  error.value = "";
  try {
    // 时钟对齐只影响待领插值的锚点，不必阻塞主数据；两者同时开始
    const clock = withTimeout(syncChainClock(), 5_000).catch(() => undefined);
    await Promise.all([clock, withTimeout(loadInner(card), 8_000)]);
    // loadInner 已经拿到「我持有几张卡」，卡详情 / 卡面 / ETH 余额一起发出去
    await Promise.all([loadMyCards(card), loadTierArt(card), loadEthBalance()]);
  } catch (cause) {
    error.value = errorMessage(cause);
  } finally {
    loading.value = false;
  }
}

/** ETH 余额只用于「ETH 也能买卡」的提示，和主数据并行读 */
async function loadEthBalance(): Promise<void> {
  const owner = account.value;
  if (!owner) {
    ethBalance.value = 0n;
    return;
  }
  try {
    ethBalance.value = await publicClient.getBalance({ address: owner });
  } catch {
    // 读不到就沿用上一次的数值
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
}, 8_000);

const clockTimer = setInterval(() => {
  nowMs.value = chainNow();
}, 250);

onBeforeUnmount(() => {
  clearInterval(pollTimer);
  clearInterval(clockTimer);
});

async function mint(tierId: number): Promise<void> {
  if (!isConnected.value || !walletClient() || !account.value || !CARD_ADDRESS) return;
  const tier = tiers.value[tierId];
  if (!tier) return;

  busy.value = true;
  busyTierId.value = tierId;
  error.value = "";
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

/**
 * 一键领取：合约里的 claimAllTokens 一次交易领完名下所有卡。
 * 金额全部由合约算，前端只把卡号打包提交，不做任何预判。
 */
async function claimEverything(): Promise<void> {
  const card = CARD_ADDRESS;
  const owner = account.value;
  if (!card || !owner || !isConnected.value || myCards.value.length === 0) return;

  busy.value = true;
  error.value = "";
  try {
    const { request } = await publicClient.simulateContract({
      address: card,
      abi: cardAbi,
      functionName: "claimAllTokens",
      args: [myCards.value.map((item) => item.tokenId)],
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
  try {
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
});
watch(() => account.value, load);
</script>
