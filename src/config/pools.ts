/**
 * 资金分配的「计划表」——这是展示与评估的固定口径，与链上有没有存款无关。
 *
 * 为什么要有这份表：池子是上线前评估后定死的（见 agic-protocol/SOURCES.md），
 * 页面上要一直能看到「我们打算把资金放哪、各能拿多少」，而不是等用户存钱之后
 * 靠链上采样才显示出来——那样新部署的站永远是空的。
 *
 * `label` 必须和 VITE_SOURCE_LABELS 里的名字逐字一致：这是把计划表对上链上适配器
 * 地址的唯一依据（适配器地址每次重部署都会变，名字不会）。
 *
 * APY 是 2026-12-09 在 fork（块 68,200,000）上实测的快照：
 *   Aave   = getReserveData().currentLiquidityRate
 *   Comet  = getSupplyRate(getUtilization())
 *   Morpho / Yearn = SOURCES.md 记录的实测值
 * 更新时改这里即可，不用动组件。
 */
export interface PoolPlanEntry {
  /** 与 VITE_SOURCE_LABELS 的显示名一致 */
  label: string;
  /** 评估年化（bps） */
  apyBps: number;
  /** 链上风险权重（bps），用于排序与加权展示 */
  riskBps: number;
  /** 抵押物构成，展示用 */
  collateral: string;
}

export const POOL_PLAN: Record<string, PoolPlanEntry[]> = {
  weth: [
    { label: "Aave WETH", apyBps: 158, riskBps: 10_000, collateral: "全市场混合" },
    { label: "Compound V3 WETH", apyBps: 126, riskBps: 10_000, collateral: "全市场混合" },
    { label: "Morpho Moonwell ETH", apyBps: 170, riskBps: 9_500, collateral: "ETH 主市场" },
    { label: "Morpho Gauntlet WETH", apyBps: 170, riskBps: 9_500, collateral: "ETH 主市场" },
    { label: "Yearn OG WETH", apyBps: 760, riskBps: 7_000, collateral: "含激励，规模小" },
  ],
  usdc: [
    { label: "Aave USDC", apyBps: 319, riskBps: 10_000, collateral: "全市场混合" },
    { label: "Compound V3 USDC", apyBps: 247, riskBps: 10_000, collateral: "全市场混合" },
    { label: "Morpho Gauntlet Prime", apyBps: 408, riskBps: 8_000, collateral: "cbBTC 91% / WETH 7%" },
    { label: "Morpho Steakhouse HY", apyBps: 458, riskBps: 5_000, collateral: "cbXRP 71% 等长尾" },
    { label: "Yearn OG USDC", apyBps: 424, riskBps: 5_500, collateral: "cbXRP 62% / cbBTC 32%" },
  ],
};

export function poolPlan(vaultKey?: string): PoolPlanEntry[] {
  return vaultKey ? (POOL_PLAN[vaultKey] ?? []) : [];
}

/**
 * 计划年化（小数，如 0.0364）——按风险权重加权。
 * 配比=风险归一化后，它等于「全部资金按目标比例铺满」的实际加权年化，
 * 所以不需要读链上池子表也能拿到这个数（卡页就用它算每秒待领的增速）。
 */
export function planApyOf(vaultKey?: string): number {
  const entries = poolPlan(vaultKey);
  let weight = 0;
  let sum = 0;
  for (const entry of entries) {
    weight += entry.riskBps;
    sum += (entry.apyBps / 10_000) * entry.riskBps;
  }
  return weight === 0 ? 0 : sum / weight;
}
