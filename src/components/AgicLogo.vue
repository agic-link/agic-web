<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 240 240"
    fill="none"
    class="agic-logo"
    :class="{ 'agic-logo--animated': animated }"
    aria-hidden="true"
  >
    <defs>
      <!--
        双周期渐变：形状上始终同时出现多种颜色，沿对角线平移半个周期即可无缝循环。
      -->
      <linearGradient id="ag-flow" gradientUnits="userSpaceOnUse" x1="-120" y1="-120" x2="360" y2="360">
        <stop offset="0" stop-color="#FF0B8F" />
        <stop offset="0.0833" stop-color="#8F6CF2" />
        <stop offset="0.1666" stop-color="#22C3F2" />
        <stop offset="0.25" stop-color="#3FD9B8" />
        <stop offset="0.3333" stop-color="#FFC53D" />
        <stop offset="0.4166" stop-color="#FF6B4A" />
        <stop offset="0.5" stop-color="#FF0B8F" />
        <stop offset="0.5833" stop-color="#8F6CF2" />
        <stop offset="0.6666" stop-color="#22C3F2" />
        <stop offset="0.75" stop-color="#3FD9B8" />
        <stop offset="0.8333" stop-color="#FFC53D" />
        <stop offset="0.9166" stop-color="#FF6B4A" />
        <stop offset="1" stop-color="#FF0B8F" />
        <animateTransform
          v-if="animated"
          attributeName="gradientTransform"
          type="translate"
          from="0 0"
          to="240 240"
          dur="10s"
          repeatCount="indefinite"
        />
      </linearGradient>
    </defs>

    <!-- 异形 A：五段互相交叠的彩带，只用渐变本体，不再叠一圈描边 -->
    <g stroke="url(#ag-flow)" stroke-width="26" stroke-linecap="round" stroke-linejoin="round" class="agic-logo__body">
      <path d="M120 26 L38 214" />
      <path d="M120 26 L202 214" />
      <path d="M58 146 H182" />
      <path d="M74 214 L170 150" />
      <path d="M166 214 L70 150" />
    </g>

    <!-- 高光沿笔画滑过 -->
    <g stroke="#fff" stroke-width="26" stroke-linecap="round" fill="none" class="agic-logo__sheen">
      <path pathLength="100" d="M120 26 L38 214" />
      <path pathLength="100" d="M120 26 L202 214" />
      <path pathLength="100" d="M58 146 H182" />
      <path pathLength="100" d="M74 214 L170 150" />
      <path pathLength="100" d="M166 214 L70 150" />
    </g>
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ size?: number; animated?: boolean }>(), {
  size: 46,
  animated: true,
});
</script>

<style>
.agic-logo__sheen {
  stroke-dasharray: 12 88;
  stroke-dashoffset: 100;
  opacity: 0;
}

.agic-logo--animated .agic-logo__sheen {
  animation: agic-sheen 3s linear infinite;
}

@keyframes agic-sheen {
  0% {
    stroke-dashoffset: 100;
    opacity: 0;
  }
  20% {
    opacity: 0.28;
  }
  70% {
    opacity: 0.28;
  }
  100% {
    stroke-dashoffset: 0;
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .agic-logo--animated .agic-logo__sheen {
    animation: none;
  }
}
</style>
