import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { ref, watch } from 'vue';

const GUIDE_KEY = 'desktop-starter-guide-v1';

export function useDesktopStarterGuide(eligibleScope: () => ScopedStorage | null) {
  const visible = ref(false);
  let dismissed = false;

  watch(
    eligibleScope,
    async (scope, _previous, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      visible.value = false;
      if (!scope || scope.scope.userId !== null || dismissed) return;
      try {
        const saved = await scope.get(GUIDE_KEY);
        if (current && !dismissed) visible.value = saved === null;
      } catch {
        // 无法确定是否已跳过时，宁可不打扰用户，也不阻断桌面。
      }
    },
    { immediate: true },
  );

  function dismiss(): void {
    const scope = eligibleScope();
    dismissed = true;
    visible.value = false;
    if (scope?.scope.userId === null) void scope.set(GUIDE_KEY, 'dismissed').catch(() => {});
  }

  return { visible, dismiss };
}
