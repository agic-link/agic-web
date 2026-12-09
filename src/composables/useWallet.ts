import { computed, ref } from "vue";
import { createWalletClient, custom, getAddress, type Address, type EIP1193Provider } from "viem";

import { CHAIN, CHAIN_ID } from "../config";
import { useI18n } from "../i18n";
import { publicClient, setWalletReadProvider, syncReadProvider } from "../lib/clients";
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

/**
 * 钱包返回的地址大小写不一定合规，viem 会做 EIP-55 校验并直接报
 * "Address ... is invalid"，所以一律转小写再算 checksum。
 */
function normalize(address?: string): Address | undefined {
  if (!address) return undefined;
  try {
    return getAddress(address.toLowerCase());
  } catch {
    return undefined;
  }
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
    bind();

    // 读节点只比对 chainId（eth_chainId 不需要授权）——
    // 所以还没点「连接钱包」时也能把读请求切到钱包节点
    await syncReadProvider(eth);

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
      account.value = normalize(accounts[0]);
      chainId.value = Number(id);
      await refreshBalance();
    } catch (cause) {
      error.value = errorMessage(cause);
    }
  }

  /** 给钱包“添加/切换网络”用的参数，自动添加失败时界面会把它显式展示出来 */
  const chainParams = {
    chainId: chainIdHex,
    chainName: CHAIN.name,
    nativeCurrency: CHAIN.nativeCurrency,
    rpcUrls: [...CHAIN.rpcUrls.default.http],
    blockExplorerUrls: [CHAIN.blockExplorers?.default.url ?? "https://basescan.org"],
  };

  /**
   * 切到本站的链。不再只认 4902：不同钱包把“未知链”包成 4902 / -32603 / 4901，
   * 只看 code 会导致切不动也不报错（点了没反应）。这里失败就一律走 add，再不行把错误显示出来。
   */
  async function switchToBase(): Promise<void> {
    const eth = injected();
    if (!eth) {
      error.value = useI18n().t("wallet.noWallet");
      return;
    }
    error.value = "";
    try {
      await eth.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: chainIdHex }],
      });
    } catch {
      // 钱包里没这条链（fork 的自定义 chainId 一定会走到这里）—— 直接请求添加
      try {
        await eth.request({ method: "wallet_addEthereumChain", params: [chainParams] });
      } catch (cause) {
        error.value = errorMessage(cause);
      }
    }
    // 不管成功与否都重读一次，成功就自动更新 isWrongChain，失败也能拿到真实状态
    await refresh();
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
      account.value = normalize(accounts[0]);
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
      account.value = normalize((accounts as string[])[0]);
      void refreshBalance();
    });
    eth.on?.("chainChanged", (id: unknown) => {
      chainId.value = Number(id);
      setWalletReadProvider(eth, chainId.value);
      void refreshBalance();
    });  }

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
    chainParams,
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
