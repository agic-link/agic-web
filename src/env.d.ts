/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BASE_RPC_URL?: string;
  readonly VITE_VAULT_WETH?: string;
  readonly VITE_VAULT_USDC?: string;
  readonly VITE_CARD_AGIC?: string;
  readonly VITE_HISTORY_FROM_BLOCK?: string;
  readonly VITE_SOURCE_LABELS?: string;
  readonly VITE_GITHUB_ORG?: string;
  readonly VITE_FEE_ROUTER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  ethereum?: import("viem").EIP1193Provider;
}
