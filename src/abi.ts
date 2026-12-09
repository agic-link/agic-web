import { parseAbi } from "viem";

export const vaultAbi = parseAbi([
  "function asset() view returns (address)",
  "function decimals() view returns (uint8)",
  "function totalAssets() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function accountedAssets() view returns (uint256)",
  "function sources() view returns (address[])",
  "function registry() view returns (address)",
  "function balanceOf(address owner) view returns (uint256)",
  "function maxDeposit(address receiver) view returns (uint256)",
  "function maxWithdraw(address owner) view returns (uint256)",
  "function previewDeposit(uint256 assets) view returns (uint256)",
  "function previewRedeem(uint256 shares) view returns (uint256)",
  "function convertToAssets(uint256 shares) view returns (uint256)",
  "function deposit(uint256 assets, address receiver) returns (uint256)",
  "function withdraw(uint256 assets, address receiver, address owner) returns (uint256)",
  "function redeem(uint256 shares, address receiver, address owner) returns (uint256)",
  "function depositsPaused() view returns (bool)",
  "function performanceFeeBps() view returns (uint16)",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

export const registryAbi = parseAbi([
  "function capOf(address vault, address source) view returns (uint256)",
  "function isExitOnly(address vault, address source) view returns (bool)",
  "function isListed(address vault, address source) view returns (bool)",
]);

export const yieldSourceAbi = parseAbi([
  "function totalAssets() view returns (uint256)",
  "function maxWithdraw() view returns (uint256)",
]);

/** 各适配器用来识别自身类型的 getter，取到地址即说明是那一种 */
export const adapterKindAbi = parseAbi([
  "function pool() view returns (address)",
  "function comet() view returns (address)",
  "function cToken() view returns (address)",
  "function target() view returns (address)",
  "function underlying() view returns (address)",
]);

/** Aave V3 Pool：currentLiquidityRate 是 ray(1e27) 计价的年化 APR */
export const aavePoolAbi = parseAbi([
  "function getReserveData(address asset) view returns ((uint256 configuration, uint128 liquidityIndex, uint128 currentLiquidityRate, uint128 variableBorrowIndex, uint128 currentVariableBorrowRate, uint128 currentStableBorrowRate, uint40 lastUpdateTimestamp, uint16 id, address aTokenAddress, address stableDebtTokenAddress, address variableDebtTokenAddress, address interestRateStrategyAddress, uint128 accruedToTreasury, uint128 unbacked, uint128 isolationModeTotalDebt))",
]);

/** Compound V3 Comet：getSupplyRate 以 1e18 计价的每秒利率 */
export const cometAbi = parseAbi([
  "function getUtilization() view returns (uint64)",
  "function getSupplyRate(uint256 utilization) view returns (uint64)",
]);

/** Compound V2 cToken：每块利率，1e18 计价 */
export const cTokenAbi = parseAbi([
  "function supplyRatePerBlock() view returns (uint256)",
  "function exchangeRateStored() view returns (uint256)",
  "function getCash() view returns (uint256)",
]);

/** ERC-4626：没有利率视图，用份额价变化估算 */
export const erc4626Abi = parseAbi([
  "function convertToAssets(uint256 shares) view returns (uint256)",
  "function totalAssets() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
]);

export const cardAbi = parseAbi([
  "function paymentToken() view returns (address)",
  "function tiersLength() view returns (uint256)",
  "function tierInfo(uint8 tierId) view returns ((uint96 price, uint8 weight, uint16 maxSupply, uint16 minted))",
  "function totalWeight() view returns (uint256)",
  "function rewardTokens() view returns (address[])",
  "function totalFunded(address token) view returns (uint256)",
  "function pendingOf(uint256 tokenId, address token) view returns (uint256)",
  "function claimedAmount(uint256 tokenId, address token) view returns (uint256)",
  "function pendingAll(uint256 tokenId) view returns (address[] tokens, uint256[] amounts)",
  "function balanceOf(address owner) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function tokenByIndex(uint256 index) view returns (uint256)",
  "function tokenOfOwnerByIndex(address owner, uint256 index) view returns (uint256)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function tierImage(uint8 tierId) view returns (string)",
  "function tierOf(uint256 tokenId) view returns (uint8)",
  "function mint(uint8 tierId) returns (uint256)",
  "function claim(uint256 tokenId, address token) returns (uint256)",
  "function claimAll(uint256 tokenId) returns (uint256)",
  "function claimAllTokens(uint256[] tokenIds) returns (uint256)",
]);

export const feeRouterAbi = parseAbi([
  "function venueCount() view returns (uint256)",
  "function venueAt(uint256 index) view returns ((address vault, uint16 cardShareBps, bool enabled))",
  "function distribute() returns (uint256, uint256)",
]);

export const vaultEventAbi = parseAbi([
  "event Deposit(address indexed sender, address indexed owner, uint256 assets, uint256 shares)",
  "event Withdraw(address indexed sender, address indexed receiver, address indexed owner, uint256 assets, uint256 shares)",
]);

export const cardEventAbi = parseAbi([
  "event CardMinted(address indexed to, uint256 indexed tokenId, uint8 tierId, uint256 price)",
  "event Claimed(address indexed owner, uint256 indexed tokenId, address indexed token, uint256 amount)",
]);

/** WETH：ETH ↔ WETH 包装，存 WETH 金库时用原生 ETH 补齐差额 */
export const wethAbi = parseAbi([
  "function deposit() payable",
  "function withdraw(uint256 wad)",
  "function balanceOf(address owner) view returns (uint256)",
]);

/** AgicZap：把「ETH→WETH + 授权 + 存入/买卡」压成一笔；multicall 可任意组合本合约的函数 */
export const zapAbi = parseAbi([
  "function depositTo(address vault, uint256 assets, address receiver) payable returns (uint256 shares)",
  "function mintCard(address card, uint8 tierId, address receiver) payable returns (uint256 tokenId)",
  "function wrapEth(uint256 amount) payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
  "function weth() view returns (address)",
]);
