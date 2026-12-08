import { createRouter, createWebHistory } from "vue-router";

import RiskView from "./views/RiskView.vue";
import CardsView from "./views/CardsView.vue";
import HistoryView from "./views/HistoryView.vue";
import VaultView from "./views/VaultView.vue";
import VaultsView from "./views/VaultsView.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", name: "vaults", component: VaultsView },
    { path: "/vault/:address", name: "vault", component: VaultView, props: true },
    { path: "/cards", name: "cards", component: CardsView },
    { path: "/history", name: "history", component: HistoryView },
    { path: "/risk", name: "risk", component: RiskView },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});

export default router;
