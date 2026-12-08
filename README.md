# agic-web

AGIC 收益聚合协议的前端 —— Vue 3 + Vite + TypeScript + viem，直连 Base 链上合约，无自建后端。

## 页面

| 路由 | 内容 |
|---|---|
| `/` | WETH / USDC 金库：TVL、综合 APY、资金分布、存入 / 取出 |
| `/cards` | 利息卡（AIC）：档位、链上 SVG 卡面、铸造、待领、全部领取 |
| `/history` | 从链上事件还原的存取 / 铸造 / 领取记录 |
| `/risk` | 各池资金分布、上游是否已满、退出状态 |

## 目录

```
src
├── components      # 排版与表格组件
├── composables     # useWallet / useVaultData / useHistory / useTheme
├── i18n            # 语言入口 + locales/{zh,zh-Hant,en,ja,ko}.ts
├── lib             # viem client、格式化、错误映射
├── views           # 四个页面
├── abi.ts          # 手写 ABI 片段（parseAbi）
└── config.ts       # 从 import.meta.env 读取地址
```

## 开发

```shell
cp .env.example .env      # 填入 vault / 卡 / 路由地址
npm install
npm run dev               # http://127.0.0.1:5173
npm run build             # vue-tsc + vite build
```

## 多语言

支持简体中文、繁体中文、英语、日语、韩语。

- `navigator.languages` 按优先级匹配，**匹配不上的一律回退英文**；
- 用户手动选择后写入 `localStorage["agic.locale"]`，优先于系统语言；
- 缺翻译键时同样回退英文（不会漏出 key 或中文）。

## 说明

- 卡面只用链上 `tierImage(tierId)` 返回的 SVG，本地不再维护第二套卡面，避免加载时先闪旧图。
- 历史记录按交易哈希聚合：一次「全部领取」只显示为一条记录。
- 待领金额由前端按金库当前年化实时推算，时钟基准取链上区块时间，链上结算后自动重新锚定。
- **wstETH 是 WETH 金库的一个收益源**（`WstEthAdapter`）：WETH 换成 wstETH 持有，吃 Lido 质押升值。
  Base 上量不出其年化（12 小时内 DEX 价差不足一跳），所以用 `VITE_SOURCE_APY_BPS={"0x...":300}` 补一个展示值。
