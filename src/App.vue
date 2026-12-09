<template>
  <div class="shell">
    <div v-if="IS_FORK" class="fork-banner" role="status">
      <span class="fork-banner__tag">{{ t("fork.tag") }}</span>
      <span class="fork-banner__text">{{ t("fork.text") }}</span>
    </div>

    <header ref="topbarRef" class="topbar">
      <RouterLink to="/" class="brand">
        <AgicLogo :size="42" />
        <span class="brand-text">
          <b>AGIC</b>
          <i>yield router</i>
        </span>
      </RouterLink>

      <nav class="nav nav--desktop">
        <RouterLink v-for="item in navItems" :key="item.to" :to="item.to">{{ item.label }}</RouterLink>
      </nav>

      <button
        class="icon-btn menu-btn"
        :class="{ 'is-open': menuOpen }"
        :aria-label="t('nav.menu')"
        :aria-expanded="menuOpen"
        @click="menuOpen = !menuOpen"
      >
        <span class="menu-btn__bars" aria-hidden="true"><i /><i /><i /></span>
      </button>

      <div class="topbar__right">
        <ThemeToggle />
        <div class="lang">
          <button
            class="icon-btn text"
            aria-label="Language"
            :aria-expanded="langOpen"
            @click="langOpen = !langOpen"
          >
            {{ current.short }}
          </button>
          <ul v-if="langOpen" class="lang__menu">
            <li v-for="item in locales" :key="item.id">
              <button
                class="lang__item"
                :class="{ 'is-active': item.id === locale }"
                @click="pickLocale(item.id)"
              >
                {{ item.label }}
              </button>
            </li>
          </ul>
        </div>
        <ConnectButton />
      </div>

      <Transition name="sheet">
        <div v-if="menuOpen" class="menu-sheet" role="menu">
          <p class="menu-sheet__title">{{ t("nav.menuTitle") }}</p>
          <RouterLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="menu-item"
            role="menuitem"
            @click="menuOpen = false"
          >
            <span class="menu-item__text">
              <b>{{ item.label }}</b>
              <em>{{ item.desc }}</em>
            </span>
            <span class="menu-item__arrow" aria-hidden="true">→</span>
          </RouterLink>
        </div>
      </Transition>
    </header>

    <main class="main">
      <RouterView />
    </main>

    <footer class="footer">
      <div class="footer__grid">
        <div class="footer__brand-col">
          <span class="footer__brand"><AgicLogo :size="24" /> AGIC</span>
          <p class="footer__blurb">{{ t("footer.blurb") }}</p>
          <span class="footer__net"><span class="dot" aria-hidden="true" /> {{ t(IS_FORK ? "footer.networkFork" : "footer.network") }}</span>
        </div>

        <nav class="footer__col" :aria-label="t('footer.product')">
          <h4>{{ t("footer.product") }}</h4>
          <RouterLink v-for="item in navItems" :key="item.to" :to="item.to">{{ item.label }}</RouterLink>
        </nav>

        <div class="footer__col">
          <h4>{{ t("footer.contracts") }}</h4>
          <a v-for="c in contractLinks" :key="c.label" :href="c.href" target="_blank" rel="noreferrer">
            {{ c.label }} <span aria-hidden="true">↗</span>
          </a>
          <span v-if="!contractLinks.length" class="footer__muted">—</span>
        </div>

        <div class="footer__col">
          <h4>{{ t("footer.resources") }}</h4>
          <a href="https://basescan.org" target="_blank" rel="noreferrer">BaseScan <span aria-hidden="true">↗</span></a>
          <a href="https://docs.base.org" target="_blank" rel="noreferrer">Base Docs <span aria-hidden="true">↗</span></a>
          <a href="https://eips.ethereum.org/EIPS/eip-4626" target="_blank" rel="noreferrer">
            ERC-4626 <span aria-hidden="true">↗</span>
          </a>
          <a :href="GITHUB_URL" target="_blank" rel="noreferrer">
            GitHub <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      <div class="footer__bottom">
        <span>{{ t("footer.rights") }}</span>
        <span class="footer__disclaimer">{{ t("footer.disclaimer") }}</span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";

import AgicLogo from "./components/AgicLogo.vue";
import ConnectButton from "./components/ConnectButton.vue";
import ThemeToggle from "./components/ThemeToggle.vue";
import { CARD_ADDRESS, GITHUB_URL, IS_FORK, VAULTS } from "./config";
import { useTheme } from "./composables/useTheme";
import { useWallet } from "./composables/useWallet";
import { useI18n } from "./i18n";
import { shortAddress } from "./lib/format";

const wallet = useWallet();
const { t, locale, current, locales, setLocale } = useI18n();
const { init: initTheme } = useTheme();
const route = useRoute();

initTheme();

const navItems = computed(() => [
  { to: "/", label: t("nav.vaults"), desc: t("nav.vaults.desc") },
  { to: "/cards", label: t("nav.cards"), desc: t("nav.cards.desc") },
  { to: "/history", label: t("nav.history"), desc: t("nav.history.desc") },
  { to: "/risk", label: t("nav.risk"), desc: t("nav.risk.desc") },
]);

const contractLinks = computed(() => {
  const links = VAULTS.map((vault) => ({
    label: vault.label,
    href: `https://basescan.org/address/${vault.address}`,
  }));
  if (CARD_ADDRESS) {
    links.push({
      label: `AIC ${shortAddress(CARD_ADDRESS)}`,
      href: `https://basescan.org/address/${CARD_ADDRESS}`,
    });
  }
  return links;
});

const menuOpen = ref(false);
const langOpen = ref(false);
const topbarRef = ref<HTMLElement | null>(null);

function pickLocale(next: typeof locale.value): void {
  setLocale(next);
  langOpen.value = false;
}

function closeOnOutside(event: MouseEvent): void {
  if (langOpen.value && !(event.target as HTMLElement).closest(".lang")) langOpen.value = false;
  if (!menuOpen.value) return;
  const el = topbarRef.value;
  if (el && !el.contains(event.target as Node)) menuOpen.value = false;
}

function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    menuOpen.value = false;
    langOpen.value = false;
  }
}

/** 路由切换后收起菜单，避免弹层遮挡新页面 */
watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false;
    langOpen.value = false;
  },
);

onMounted(async () => {
  document.addEventListener("mousedown", closeOnOutside);
  document.addEventListener("keydown", closeOnEscape);
  await wallet.refresh();
  wallet.bind();
});

onBeforeUnmount(() => {
  document.removeEventListener("mousedown", closeOnOutside);
  document.removeEventListener("keydown", closeOnEscape);
});
</script>
