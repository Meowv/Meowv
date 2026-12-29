import type { useWindowsStore } from '@/app/windows/windows';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { computed, ref, watch } from 'vue';

// 继续尊重旧版的“跳过引导”，不为改版重置访客的选择。
const GUIDE_KEY = 'desktop-starter-guide-v1';
export const GUIDE_STEPS = ['apps', 'calculator', 'minimize', 'restore'] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

export function useDesktopStarterGuide(
  eligibleScope: () => ScopedStorage | null,
  windows: ReturnType<typeof useWindowsStore>,
  onComplete: () => void,
) {
  const step = ref<GuideStep>();
  const replaying = ref(false);
  const welcome = ref(false);
  const front = computed(() => windows.visible.at(-1)?.id);
  let dismissed = false;

  watch(
    eligibleScope,
    async (scope, _previous, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      step.value = undefined;
      replaying.value = false;
      welcome.value = false;
      if (!scope || scope.scope.userId !== null || dismissed) return;
      try {
        const saved = await scope.get(GUIDE_KEY);
        if (current && !dismissed && !replaying.value && saved === null) {
          welcome.value = !front.value;
        }
      } catch {
        // 无法确定是否已跳过时，宁可不打扰用户，也不阻断桌面。
      }
    },
    { immediate: true },
  );

  function replay(): void {
    welcome.value = false;
    replaying.value = true;
    step.value = front.value === 'apps' ? 'calculator' : 'apps';
  }

  function dismiss(reason: 'dismissed' | 'completed' = 'dismissed'): void {
    const scope = eligibleScope();
    dismissed = true;
    step.value = undefined;
    replaying.value = false;
    welcome.value = false;
    if (scope?.scope.userId === null) void scope.set(GUIDE_KEY, reason).catch(() => {});
  }

  // 只认窗口宿主的实际结果。点击被拦截、动画尚未结束、关闭而非最小化都不能算完成。
  watch([front, () => windows.get('calculator')?.minimized], ([app, minimized]) => {
    if (!step.value) return;
    if (step.value === 'restore' && app === 'calculator' && minimized === false) {
      dismiss('completed');
      onComplete();
    } else if (step.value === 'minimize' && minimized) {
      step.value = 'restore';
    } else if (app === 'apps') {
      step.value = 'calculator';
    } else if (step.value === 'calculator' && app === 'calculator') {
      step.value = 'minimize';
    } else if (
      (step.value === 'calculator' && !windows.visible.some(({ id }) => id === 'apps')) ||
      ((step.value === 'minimize' || step.value === 'restore') && minimized === undefined)
    ) {
      step.value = 'apps';
    }
  });

  // 用户转去做其他事情时让出桌面，不遮挡无关应用。主动重播可从任意桌面开始。
  const visibleStep = computed(() => {
    if (step.value === 'apps' && front.value) return;
    if (step.value === 'calculator' && front.value !== 'apps') return;
    if (step.value === 'minimize' && front.value !== 'calculator') return;
    return step.value;
  });

  return { welcome, visibleStep, replaying, replay, dismiss };
}
