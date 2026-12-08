import { ref } from "vue";

export type Theme = "dark" | "light";

const STORAGE_KEY = "agic.theme";
const theme = ref<Theme>("dark");
let started = false;

function apply(next: Theme): void {
  document.documentElement.dataset.theme = next;
}

/** 深浅主题：跟随首次访问时的系统偏好，之后以用户选择为准 */
export function useTheme() {
  function init(): void {
    if (started) return;
    started = true;

    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") {
      theme.value = saved;
    } else if (typeof window.matchMedia === "function") {
      theme.value = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    apply(theme.value);
  }

  function toggle(): void {
    theme.value = theme.value === "dark" ? "light" : "dark";
    localStorage.setItem(STORAGE_KEY, theme.value);
    apply(theme.value);
  }

  return { theme, init, toggle };
}
