import { computed, ref } from "vue";
import { createWalletClient, custom, type Address, type EIP1193Provider } from "viem";

import { CHAIN, CHAIN_ID } from "../config";
import { useI18n } from "../i18n";
import { publicClient } from "../lib/clients";
import { errorMessage } from "../lib/errors";

const DISCONNECT_KEY = "agic.wallet.disconnected";

const provider = ref<EIP1193Provider>();
const account = ref<Address>();
const chainId = ref<number>();
const balance = ref(0n);
const connecting = ref(false);
const copied = ref(false);
const error = ref("");
let bound = false;
let copyTimer: ReturnType<typeof setTimeout> | undefined;

function injected(): EIP1193Provider | undefined {
  return (globalThis as { ethereum?: EIP1193Provider }).ethereum;
}

const chainIdHex = `0x${CHAIN_ID.toString(16)}`;

export function useWallet() {
  const hasWallet = computed(() => Boolean(provider.value));
  const isConnected = computed(() => Boolean(account.value));
  const isWrongChain = computed(() => isConnected.value && chainId.value !== CHAIN_ID);
  const chainName = computed(() => {
    if (chainId.value === CHAIN_ID) return CHAIN.name;
    return chainId.value ? `Chain ${chainId.value}` : "—";
  });
  const explorerUrl = computed(() =>
    account.value ? `https://basescan.org/address/${account.value}` : "https://basescan.org",
  );

  async function refreshBalance(): Promise<void> {
    if (!account.value) {
      balance.value = 0n;
      return;
    }
    try {
      balance.value = await publicClient.getBalance({ address: account.value });
    } catch {
      balance.value = 0n;
    }
  }

  async function refresh(): Promise<void> {
    const eth = injected();
    provider.value = eth;
    if (!eth) return;

    // 用户主动断开后，不再自动连回来
    if (localStorage.getItem(DISCONNECT_KEY) === "1") {
      account.value = undefined;
      chainId.value = undefined;
      balance.value = 0n;
      return;
    }

    try {
      const [accounts, id] = (await Promise.all([
        eth.request({ method: "eth_accounts" }),
        eth.request({ method: "eth_chainId" }),
      ])) as [Address[], string];
      account.value = accounts[0];
      chainId.value = Number(id);
      await refreshBalance();
    } catch (cause) {
      error.value = errorMessage(cause);
    }
  }

  async function switchToBase(): Promise<void> {
    const eth = injected();
    if (!eth) return;
    try {
      await eth.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: chainIdHex }],
      });
    } catch (cause) {
      const code = (cause as { code?: number }).code;
      if (code !== 4902) throw cause;
      // 4902 = 钱包里没这条链（fork 的自定义 chainId 一定走到这里）
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainIdHex,
            chainName: CHAIN.name,
            nativeCurrency: CHAIN.nativeCurrency,
            rpcUrls: [...CHAIN.rpcUrls.default.http],
            blockExplorerUrls: [CHAIN.blockExplorers?.default.url ?? "https://basescan.org"],
          },
        ],
      });
    }
  }

  async function connect(): Promise<void> {
    const eth = injected();
    if (!eth) {
      error.value = useI18n().t("wallet.noWallet");
      return;
    }
    connecting.value = true;
    error.value = "";
    try {
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
      account.value = accounts[0];
      localStorage.removeItem(DISCONNECT_KEY);
      await refresh();
      if (chainId.value !== CHAIN_ID) await switchToBase();
    } catch (cause) {
      error.value = errorMessage(cause);
    } finally {
      connecting.value = false;
    }
  }

  /** 注入式钱包没有真正的 disconnect，这里只清本地状态并禁止自动重连 */
  function disconnect(): void {
    localStorage.setItem(DISCONNECT_KEY, "1");
    account.value = undefined;
    chainId.value = undefined;
    balance.value = 0n;
    copied.value = false;
    error.value = "";
  }

  async function copyAddress(): Promise<void> {
    if (!account.value) return;
    try {
      await navigator.clipboard.writeText(account.value);
      copied.value = true;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copied.value = false;
      }, 1500);
    } catch {
      // 剪贴板不可用时忽略
    }
  }

  function bind(): void {
    const eth = injected();
    if (!eth?.on || bound) return;
    bound = true;
    eth.on?.("accountsChanged", (accounts: unknown) => {
      account.value = (accounts as Address[])[0];
      void refreshBalance();
    });
    eth.on?.("chainChanged", (id: unknown) => {
      chainId.value = Number(id);
      void refreshBalance();
    });
  }

  function walletClient() {
    const eth = injected();
    if (!eth) throw new Error("未检测到浏览器钱包");
    return createWalletClient({ chain: CHAIN, transport: custom(eth) });
  }

  return {
    account,
    chainId,
    balance,
    connecting,
    copied,
    error,
    chainName,
    explorerUrl,
    hasWallet,
    isConnected,
    isWrongChain,
    connect,
    disconnect,
    copyAddress,
    refresh,
    refreshBalance,
    bind,
    switchToBase,
    walletClient,
  };
}
