import { computed, ref } from "vue";

import { ja } from "./locales/ja";
import { ko } from "./locales/ko";
import { zhHant } from "./locales/zh-Hant";

export type Locale = "zh" | "zh-Hant" | "en" | "ja" | "ko";

export interface LocaleOption {
  id: Locale;
  /** 语言自带的显示名，不翻译 */
  label: string;
  /** BCP-47，绑定给 Intl / toLocaleString 用 */
  tag: string;
  /** 顶栏按钮上的短标签 */
  short: string;
}

export const LOCALES: LocaleOption[] = [
  { id: "zh", label: "简体中文", tag: "zh-CN", short: "中" },
  { id: "zh-Hant", label: "繁體中文", tag: "zh-TW", short: "繁" },
  { id: "en", label: "English", tag: "en-US", short: "EN" },
  { id: "ja", label: "日本語", tag: "ja-JP", short: "日" },
  { id: "ko", label: "한국어", tag: "ko-KR", short: "한" },
];

const zh: Record<string, string> = {
  "nav.vaults": "金库",
  "nav.risk": "池子",
  "nav.cards": "利息卡",
  "nav.history": "记录",
  "nav.menu": "菜单",
  "nav.menuTitle": "导航",
  "nav.vaults.desc": "WETH / USDC 金库，资金自动分配最优收益",
  "nav.cards.desc": "利息卡，按权重瓜分绩效费",
  "nav.history.desc": "链上存取、铸造与领取记录",
  "nav.risk.desc": "钱放在哪些池子，各自还能不能再收",
  "footer.blurb": "Base 上的 ERC-4626 收益聚合协议：资金自动在借贷市场间调仓，随时可赎回。",
  "footer.network": "Base 主网运行中",
  "footer.networkFork": "Base 分叉链 · 演示环境",
  "fork.tag": "FORK 演示",
  "fork.text": "当前连接的是 Base 主网的本地分叉链：数据是固定块高的快照，合约与卡片都不是真实资产，请勿转入真实资金。",
  "footer.product": "产品",
  "footer.contracts": "合约",
  "footer.resources": "资源",
  "footer.disclaimer": "加密资产价格波动剧烈，历史收益不代表未来表现。本页不构成投资建议。",
  "footer.rights": "© 2026 AGIC · 保留所有权利",
  "wallet.connect": "连接钱包",
  "wallet.connecting": "连接中…",
  "wallet.switch": "切到 Base",
  "wallet.noWallet": "未检测到浏览器钱包",
  "wallet.address": "地址",
  "wallet.network": "网络",
  "wallet.balance": "ETH 余额",
  "wallet.copy": "点击复制",
  "wallet.copied": "已复制",
  "wallet.switchAccount": "切换账户",
  "wallet.explorer": "BaseScan",
  "wallet.disconnect": "断开连接",
  "vault.tvl": "TVL",
  "vault.sharePrice": "份额价",
  "vault.mine": "我的",
  "vault.details": "Vault",
  "vault.totalAssets": "总资产",
  "vault.idle": "闲置资金",
  "vault.unrealized": "未结算收益",
  "vault.apy": "综合 APY",
  "apy.sampling": "采样中",
  "vault.distribution": "资金分布",
  "home.eyebrow": "Base · ERC-4626 收益聚合",
  "home.title1": "让资金一直在",
  "home.title2": "最优收益上",
  "home.subtitle": "单资产金库：资金自动分配到 Aave、Compound、Morpho 等借贷市场，随时可赎回。",
  "home.metaVaults": "金库",
  "home.metaChain": "网络",
  "home.metaType": "标准",
  "home.position": "我的仓位",
  "home.readonly": "未连接",
  "home.connectHint": "连接钱包查看你的仓位与收益",
  "home.noPosition": "还没有仓位，选一个金库开始",
  "home.vaults": "金库",
  "home.vaultsHint": "数据直接读链",
  "position.title": "我的持仓",
  "position.shares": "份额",
  "position.redeemable": "可赎回",
  "position.walletBalance": "钱包余额",
  "position.connectHint": "连接钱包后显示持仓",
  "actions.title": "存入 / 取出",
  "actions.amount": "数量（{symbol}）",
  "actions.deposit": "存入",
  "actions.withdraw": "取出",
  "actions.processing": "处理中…",
  "actions.maxDeposit": "最大存入",
  "actions.maxWithdraw": "最大取出",
  "actions.expectedShares": "预计获得 {shares} 份额",
  "actions.connectFirst": "请先连接钱包",
  "actions.submitted": "交易已提交：",
  "actions.loading": "读取链上数据…",
  "alloc.title": "资金分布",
  "alloc.pool": "池",
  "alloc.amount": "金额",
  "alloc.share": "占比",
  "alloc.withdrawable": "可退出",
  "alloc.status": "状态",
  "alloc.poolFull": "已满",
  "alloc.statusNote": "「已满」表示上游市场自己的存款上限已用尽，新资金不会再分配进去；「仅退出」表示该池只许取出。",
  "alloc.normal": "正常",
  "alloc.exitOnly": "仅退出",
  "alloc.idle": "闲置",
  "alloc.noSources": "该 vault 还没有配置收益源",
  "alloc.noActive": "当前没有资金在任何池子里。",
  "alloc.holdOnly": "这个金库直接持有 wstETH，不把钱派发到其他市场；收益来自 wstETH 自身的质押升值。",
  "status.running": "运行中",
  "status.paused": "存款暂停",
  "common.invalidVault": "非法的 vault 地址",
  "common.unlimited": "无上限",
  "common.colon": "：",
  "vaults.empty": "尚未配置 vault 地址。复制 .env.example 为 .env，填入 VITE_VAULT_WETH / VITE_VAULT_USDC。",
  "risk.title": "池子分布",
  "risk.subtitle": "这是这个金库当前挑中的池子：各放了多少钱、还能不能再收、随时能不能取回。数据直接读链上。",
  "risk.empty": "尚未配置 vault 地址",
  "cards.title": "利息卡",
  "cards.subtitle": "持有卡片按权重瓜分 WETH 与 USDC 双池的绩效费。收益随卡走，随时领取。",
  "cards.tier": "档位",
  "cards.tierName": "{weight}x 卡",
  "cards.price": "价格",
  "cards.supply": "已铸造",
  "cards.weight": "权重",
  "cards.mint": "铸造",
  "cards.approveAndMint": "授权并铸造",
  "cards.soldOut": "已售罄",
  "cards.myCards": "我的卡片",
  "cards.claimEverything": "全部领取",
  "cards.claimBatchSubmitted": "已把 {count} 张卡的领取打包成一次请求提交。",
  "cards.token": "Token",
  "cards.claimable": "可领取",
  "cards.claim": "领取",
  "cards.noCards": "还没有卡片",
  "cards.notConfigured": "尚未配置利息卡地址（VITE_CARD_AGIC）",
  "cards.splitTitle": "分红机制",
  "cards.splitSubtitle": "金库一直在赚收益，赚到的钱按你手里卡的比例分给你，随时能取。",
  "cards.step1Title": "钱从哪来",
  "cards.step1Body": "金库赚到新收益时，会先扣下 {fee} 作为绩效费，这部分才是分红来源。",
  "cards.step2Title": "怎么分",
  "cards.step2Body": "这笔绩效费里，60% 放进利息卡池，剩下 40% 留给协议运营。",
  "cards.step3Title": "什么时候到账",
  "cards.step3Body": "钱一进卡池，就按你手里卡的权重比例算进待领，不用等周期，也没有锁定期。",
  "cards.step4Title": "怎么拿走",
  "cards.step4Body": "点一次「领取全部」就能把所有币取走；卡卖给别人时，还没领的部分跟着卡一起走。",
  "cards.poolTitle": "卡池分红余额",
  "cards.poolFunded": "历史累计发放",
  "cards.poolRemaining": "现在还没被领走",
  "cards.poolDrained": "已全部领走",
  "cards.poolWaiting": "待领取中",
  "cards.poolNote": "「历史累计发放」是这个卡池上线至今总共放进来过的钱；「现在还没被领走」是此刻仍留在卡池、等持卡人来取的那部分。金库每次结算收益，都会自动往池子里放一笔。",
  "cards.claimed": "已领",
  "cards.nothingPending": "当前没有待领金额。金库结算收益后才会往卡池放钱，到时这里会自动出现。",
  "cards.grossYield": "金库毛收益",
  "cards.toDepositors": "存款人（扣绩效费后）",
  "cards.toCards": "利息卡池",
  "cards.toProtocol": "协议留存",
  "cards.waterfallNote": "金库收益先扣 {fee} 绩效费；绩效费里 {cardShare} 进利息卡池，其余归协议与运营。",
  "cards.streamTitle": "本轮分红进度",
  "cards.streamEmpty": "本轮还没有分红注入",
  "cards.released": "已释放",
  "cards.remaining": "待释放",
  "cards.endsAt": "结束于",
  "cards.pending": "待领",
  "cards.pendingLive": "待领金额按金库当前年化在页面上实时推算，链上每次结算会自动校正；一笔交易就能把所有资产取走。",
  "cards.claimAll": "领取全部",
  "cards.claimNotSettled": "这些是刚累计出来的，链上还没结算；等下一次收益注入后就能真正领到。",
  "cards.perToken": "按卡权重分",
  "cards.shareTitle": "档位与分成",
  "cards.colTier": "档位",
  "cards.colPrice": "价格",
  "cards.colSupply": "总量",
  "cards.colUnits": "单卡份数",
  "cards.colShare": "单卡占比",
  "cards.colTierShare": "该档合计",
  "cards.shareNote": "占比按三档全部售罄（共 {total} 份）计算；某档若未售罄，其余档的实际占比会更高。",
  "cards.ofFees": "分红占比",
  "cards.connectFirst": "连接钱包后可铸造与领取",
  "cards.approving": "授权中…",
  "errors.rpc": "RPC 节点连接失败，请检查网络或 RPC 配置",
  "errors.range": "RPC 拒绝该区块范围，请缩小范围或设置 VITE_HISTORY_FROM_BLOCK",
  "errors.rejected": "已在钱包中取消",
  "errors.unknown": "交易失败，请稍后重试",
  "history.title": "交易记录",
  "history.subtitle": "从链上事件读取的存取与卡片记录。",
  "history.time": "时间",
  "history.type": "类型",
  "history.amount": "金额",
  "history.tx": "交易",
  "history.deposit": "存入",
  "history.withdraw": "取出",
  "history.mint": "铸造卡片",
  "history.claim": "领取分红",
  "history.card": "#{id}",
  "history.cards": "#{from}–#{to}",
  "history.empty": "还没有记录",
  "history.connect": "连接钱包后查看记录",
  "history.refresh": "刷新",
  "history.fromBlockHint": "从区块 {block} 开始扫描链上记录。",
  "history.rangeHint": "只扫描最近 {blocks} 个区块的链上记录。",
  "footer": "ERC-4626 · Base · AGIC v2",
};

const en: Record<string, string> = {
  "nav.vaults": "Vaults",
  "nav.risk": "Pools",
  "nav.cards": "Cards",
  "nav.history": "History",
  "nav.menu": "Menu",
  "nav.menuTitle": "Navigate",
  "nav.vaults.desc": "WETH / USDC vaults, auto-routed to the best yield",
  "nav.cards.desc": "Interest cards split performance fees by weight",
  "nav.history.desc": "On-chain deposits, mints and claims",
  "nav.risk.desc": "Which pools hold the capital, and which can still take more",
  "footer.blurb": "An ERC-4626 yield aggregator on Base. Funds are rebalanced across lending markets and stay withdrawable.",
  "footer.network": "Base mainnet · live",
  "footer.networkFork": "Base fork · demo",
  "fork.tag": "FORK DEMO",
  "fork.text": "This site reads a local fork of Base. Balances are a snapshot at a fixed block, and the contracts and cards are not real assets — do not send real funds.",
  "footer.product": "Product",
  "footer.contracts": "Contracts",
  "footer.resources": "Resources",
  "footer.disclaimer": "Crypto assets are volatile and past performance is not indicative. Nothing here is investment advice.",
  "footer.rights": "© 2026 AGIC · All rights reserved",
  "wallet.connect": "Connect wallet",
  "wallet.connecting": "Connecting…",
  "wallet.switch": "Switch to Base",
  "wallet.noWallet": "No browser wallet detected",
  "wallet.address": "Address",
  "wallet.network": "Network",
  "wallet.balance": "ETH balance",
  "wallet.copy": "Click to copy",
  "wallet.copied": "Copied",
  "wallet.switchAccount": "Switch account",
  "wallet.explorer": "BaseScan",
  "wallet.disconnect": "Disconnect",
  "vault.tvl": "TVL",
  "vault.sharePrice": "Share price",
  "vault.mine": "My position",
  "vault.details": "Vault",
  "vault.totalAssets": "Total assets",
  "vault.idle": "Idle",
  "vault.unrealized": "Unrealized yield",
  "vault.apy": "Net APY",
  "apy.sampling": "Sampling",
  "vault.distribution": "Allocation",
  "home.eyebrow": "Base · ERC-4626 vaults",
  "home.title1": "Keep capital on the",
  "home.title2": "best yield available",
  "home.subtitle": "Single-asset vaults that route capital into Aave, Compound and Morpho markets — redeem anytime.",
  "home.metaVaults": "Vaults",
  "home.metaChain": "Network",
  "home.metaType": "Standard",
  "home.position": "My position",
  "home.readonly": "Read only",
  "home.connectHint": "Connect a wallet to see your position",
  "home.noPosition": "No position yet — pick a vault to start",
  "home.vaults": "Vaults",
  "home.vaultsHint": "Read live from chain",
  "position.title": "My position",
  "position.shares": "Shares",
  "position.redeemable": "Redeemable",
  "position.walletBalance": "Wallet balance",
  "position.connectHint": "Connect a wallet to see your position",
  "actions.title": "Deposit / Withdraw",
  "actions.amount": "Amount ({symbol})",
  "actions.deposit": "Deposit",
  "actions.withdraw": "Withdraw",
  "actions.processing": "Processing…",
  "actions.maxDeposit": "Max deposit",
  "actions.maxWithdraw": "Max withdraw",
  "actions.expectedShares": "≈ {shares} shares",
  "actions.connectFirst": "Connect a wallet first",
  "actions.submitted": "Transaction submitted:",
  "actions.loading": "Reading on-chain data…",
  "alloc.title": "Allocation",
  "alloc.pool": "Pool",
  "alloc.amount": "Amount",
  "alloc.share": "Share",
  "alloc.withdrawable": "Withdrawable",
  "alloc.status": "Status",
  "alloc.poolFull": "Full",
  "alloc.statusNote": "\"Full\" means the upstream market's own deposit cap is used up and new capital will not be routed there; \"exit only\" means withdrawals only.",
  "alloc.normal": "Active",
  "alloc.exitOnly": "Exit only",
  "alloc.idle": "Idle",
  "alloc.noSources": "No yield source configured for this vault",
  "alloc.noActive": "No capital is currently deployed in any pool.",
  "alloc.holdOnly": "This vault simply holds wstETH instead of routing it into a market — the yield comes from wstETH itself appreciating.",
  "status.running": "Active",
  "status.paused": "Deposits paused",
  "common.invalidVault": "Invalid vault address",
  "common.unlimited": "Unlimited",
  "common.colon": ": ",
  "vaults.empty": "No vault configured. Copy .env.example to .env and set VITE_VAULT_WETH / VITE_VAULT_USDC.",
  "risk.title": "Pools",
  "risk.subtitle": "The pools this vault has picked: how much sits in each, whether it can still take more, and whether it can be pulled back at any time. Read straight from chain.",
  "risk.empty": "No vault configured",
  "cards.title": "Interest Cards",
  "cards.subtitle": "Cards share performance fees from both the WETH and USDC vaults by weight. Rewards follow the card.",
  "cards.tier": "Tier",
  "cards.tierName": "{weight}x Card",
  "cards.price": "Price",
  "cards.supply": "Minted",
  "cards.weight": "Weight",
  "cards.mint": "Mint",
  "cards.approveAndMint": "Approve & mint",
  "cards.soldOut": "Sold out",
  "cards.myCards": "My cards",
  "cards.claimEverything": "Claim all cards",
  "cards.claimBatchSubmitted": "Bundled claims for {count} cards were submitted as a single request.",
  "cards.token": "Token",
  "cards.claimable": "Claimable",
  "cards.claim": "Claim",
  "cards.noCards": "No cards yet",
  "cards.notConfigured": "Card contract not configured (VITE_CARD_AGIC)",
  "cards.splitTitle": "How dividends flow",
  "cards.splitSubtitle": "The vaults keep earning; whatever they earn is shared by the cards you hold, claimable anytime.",
  "cards.step1Title": "Where the money comes from",
  "cards.step1Body": "When a vault earns new yield, it first takes {fee} as a performance fee — that fee is what funds dividends.",
  "cards.step2Title": "How it is split",
  "cards.step2Body": "Of that fee, 60% goes into the card pool and the remaining 40% stays with the protocol.",
  "cards.step3Title": "When it reaches you",
  "cards.step3Body": "The moment money enters the pool it is credited by your card's weight — no cycles, no lock-up.",
  "cards.step4Title": "How to take it",
  "cards.step4Body": "One \"claim all\" click sweeps every asset off the card; if you sell the card, anything unclaimed goes with it.",
  "cards.poolTitle": "Card pool balance",
  "cards.poolFunded": "All-time paid in",
  "cards.poolRemaining": "Still unclaimed",
  "cards.poolDrained": "Fully claimed",
  "cards.poolWaiting": "Waiting to claim",
  "cards.poolNote": "\"All-time paid in\" is everything this pool has ever received; \"still unclaimed\" is what sits in the pool right now, waiting for card holders. Every time a vault settles its yield, a new amount is added automatically.",
  "cards.claimed": "Claimed",
  "cards.nothingPending": "Nothing pending right now. Money only enters the pool when a vault settles its yield — it will show up here automatically.",
  "cards.grossYield": "Vault gross yield",
  "cards.toDepositors": "Depositors (net of fee)",
  "cards.toCards": "Card pool",
  "cards.toProtocol": "Protocol reserve",
  "cards.waterfallNote": "Gross yield pays a {fee} performance fee; {cardShare} of that fee funds the card pool, the rest goes to the protocol.",
  "cards.streamTitle": "Current payout streams",
  "cards.streamEmpty": "No dividends injected this round yet",
  "cards.released": "Released",
  "cards.remaining": "Remaining",
  "cards.endsAt": "Ends",
  "cards.pending": "Pending",
  "cards.pendingLive": "Pending is projected live in the browser from the vaults' current APY and re-anchored whenever yield settles on-chain; one transaction sweeps every asset.",
  "cards.claimAll": "Claim all",
  "cards.claimNotSettled": "This part accrued in the browser but is not settled on chain yet — it becomes claimable after the next yield injection.",
  "cards.perToken": "split by card weight",
  "cards.shareTitle": "Tiers & split",
  "cards.colTier": "Tier",
  "cards.colPrice": "Price",
  "cards.colSupply": "Supply",
  "cards.colUnits": "Units / card",
  "cards.colShare": "Share / card",
  "cards.colTierShare": "Tier total",
  "cards.shareNote": "Shares assume all tiers sell out ({total} units); if a tier is undersold, the rest earn more.",
  "cards.ofFees": "of dividends",
  "cards.connectFirst": "Connect a wallet to mint and claim",
  "cards.approving": "Approving…",
  "errors.rpc": "RPC unreachable. Check your network or RPC endpoint.",
  "errors.range": "RPC rejected this block range. Narrow it or set VITE_HISTORY_FROM_BLOCK",
  "errors.rejected": "Rejected in wallet",
  "errors.unknown": "Transaction failed, please retry",
  "history.title": "History",
  "history.subtitle": "Deposits, withdrawals and card activity read from on-chain events.",
  "history.time": "Time",
  "history.type": "Type",
  "history.amount": "Amount",
  "history.tx": "Transaction",
  "history.deposit": "Deposit",
  "history.withdraw": "Withdraw",
  "history.mint": "Mint card",
  "history.claim": "Claim rewards",
  "history.card": "#{id}",
  "history.cards": "cards #{from}–#{to}",
  "history.empty": "No activity yet",
  "history.connect": "Connect a wallet to view history",
  "history.refresh": "Refresh",
  "history.fromBlockHint": "Scanning on-chain records from block {block}.",
  "history.rangeHint": "Scanning on-chain records from the last {blocks} blocks.",
  "footer": "ERC-4626 · Base · AGIC v2",
};

const dictionaries: Record<Locale, Record<string, string>> = {
  zh,
  "zh-Hant": zhHant,
  en,
  ja,
  ko,
};

/** 系统语言 → 支持的语言；故意不支持的一律不返回，最后统一回退英文 */
function matchLocale(tag: string): Locale | null {
  const value = tag.toLowerCase();
  if (value.startsWith("zh")) {
    // 台湾 / 香港 / 澳门，或显式声明 zh-Hant
    return /(hant|tw|hk|mo)/.test(value) ? "zh-Hant" : "zh";
  }
  if (value.startsWith("ja")) return "ja";
  if (value.startsWith("ko")) return "ko";
  if (value.startsWith("en")) return "en";
  return null;
}

function initialLocale(): Locale {
  const stored = localStorage.getItem("agic.locale");
  if (stored && stored in dictionaries) return stored as Locale;

  // navigator.languages 是按优先级排好的，取第一个能识别的；都不行就用英文
  const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of candidates) {
    const hit = matchLocale(tag);
    if (hit) return hit;
  }
  return "en";
}

const locale = ref<Locale>(initialLocale());

/** 当前语言的 BCP-47 标签，用于日期/数字格式化 */
export function localeTag(id: Locale): string {
  return LOCALES.find((item) => item.id === id)?.tag ?? "en-US";
}

export function useI18n() {
  function t(key: string, params?: Record<string, string | number>): string {
    // 缺键时统一回退英文，而不是中文
    let text = dictionaries[locale.value][key] ?? dictionaries.en[key] ?? key;
    if (params) {
      for (const [name, value] of Object.entries(params)) {
        text = text.replace(`{${name}}`, String(value));
      }
    }
    return text;
  }

  function setLocale(next: Locale): void {
    locale.value = next;
    localStorage.setItem("agic.locale", next);
    document.documentElement.lang = localeTag(next);
  }

  function toggle(): void {
    // 按钮只是快捷切换：在当前语言和英文之间来回
    setLocale(locale.value === "en" ? "zh" : "en");
  }

  /** 当前语言的显示选项，顶栏按钮用 */
  const current = computed(() => LOCALES.find((item) => item.id === locale.value) ?? LOCALES[2]);

  return { locale, current, locales: LOCALES, tag: computed(() => localeTag(locale.value)), t, setLocale, toggle };
}
