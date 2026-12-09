// 把 agic-protocol 部署脚本落盘的地址同步成 .env.local
//
//   agic-protocol: forge script script/Deploy.s.sol --broadcast   → deployments/<chainId>.json
//   这里:          npm run deploy:sync                              → .env.local（git 忽略）
//
// 用途：部署地址不再手抄进 .env。换 fork 重跑部署后，一条命令把前端指过去。
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const chainId = process.env.CHAIN_ID ?? "8453";
const jsonPath = resolve(here, "../../agic-protocol/deployments", `${chainId}.json`);

if (!existsSync(jsonPath)) {
  console.error(`找不到部署文件：${jsonPath}`);
  console.error("先在 agic-protocol 里跑一次 forge script script/Deploy.s.sol --broadcast");
  process.exit(1);
}

const d = JSON.parse(readFileSync(jsonPath, "utf8"));
const need = ["wethVault", "usdcVault", "dividendCard", "feeRouter", "poolRegistry"];
const missing = need.filter((k) => !d[k]);
if (missing.length) {
  console.error(`部署文件缺字段：${missing.join(", ")}`);
  process.exit(1);
}

const lines = [
  `# 由 scripts/sync-deployments.mjs 生成（chainId ${d.chainId}，salt ${d.saltNamespace}）`,
  "# 覆盖 .env 里的同名项；改完需要重启 vite 才生效",
  `VITE_VAULT_WETH=${d.wethVault}`,
  `VITE_VAULT_USDC=${d.usdcVault}`,
  `VITE_CARD_AGIC=${d.dividendCard}`,
  `VITE_FEE_ROUTER=${d.feeRouter}`,
  `VITE_REGISTRY=${d.poolRegistry}`,
  ...(d.zap ? [`VITE_ZAP=${d.zap}`] : []),
  ...(d.blockNumber ? [`VITE_HISTORY_FROM_BLOCK=${d.blockNumber}`] : []),
  "",
];

const envLocal = resolve(here, "../.env.local");
writeFileSync(envLocal, lines.join("\n"));
console.log(`已写入 ${envLocal}`);
for (const line of lines.slice(2, -1)) console.log("  " + line);
console.log("记得重启 vite（env 只在启动时读取）");
if (!d.blockNumber) {
  console.log("提示：清单里没有 blockNumber，VITE_HISTORY_FROM_BLOCK 需要手动维护");
}
