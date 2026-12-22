import { nextTick, ref, watch, type Ref } from 'vue';

/** 暂留正在收起的面板。反向切换复用原节点，避免丢失当前过渡进度。 */
export function useSidebarPresence(
  open: Readonly<Ref<boolean>>,
  panel: Ref<HTMLElement | undefined>,
) {
  const mounted = ref(open.value);
  watch(open, async (visible, _, onCleanup) => {
    const element = panel.value;
    if (visible || !element?.getClientRects().length) {
      mounted.value = visible;
      return;
    }
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    await nextTick();
    if (cancelled) return;
    const transitions = element
      .getAnimations()
      .filter((animation) => 'transitionProperty' in animation);
    await Promise.allSettled(transitions.map((animation) => animation.finished));
    if (!cancelled && !open.value) mounted.value = false;
  });
  return mounted;
}
