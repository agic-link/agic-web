<template>
  <button class="icon-btn" :aria-label="label" :title="label" @click="toggle">
    <!-- 当前是暗色 → 显示太阳，表示“切到亮色” -->
    <svg v-if="theme === 'dark'" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle cx="12" cy="12" r="4.2" fill="currentColor" />
      <g stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
      </g>
    </svg>
    <!-- 当前是亮色 → 显示月亮 -->
    <svg v-else viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.7 8.7 0 1 0 11.1 11.1Z"
        fill="currentColor"
      />
    </svg>
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { useTheme } from "../composables/useTheme";

const { theme, toggle } = useTheme();
const label = computed(() => (theme.value === "dark" ? "切换亮色主题" : "切换暗色主题"));
</script>
