import { ref, watch } from 'vue';

const EDGE_HEIGHT = 4;
const HIDE_DELAY = 120;

/**
 * 真全屏时菜单栏默认隐藏：只有指针抵达屏幕顶部边缘才唤出，离开后自动收回。
 * 普通状态不接管菜单栏，面板打开或焦点仍在弹层时保持可见。
 */
export function useFullscreenMenuBar(
  fullscreen: () => boolean,
  panelOpen: () => boolean,
  fullscreenId: () => string | undefined,
) {
  const revealed = ref(false);
  let hideTimer: number | undefined;
  let lastY = Number.POSITIVE_INFINITY;

  function clearHide() {
    if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    hideTimer = undefined;
  }

  function hide() {
    clearHide();
    revealed.value = false;
  }

  function scheduleHide() {
    if (!revealed.value) return;
    clearHide();
    hideTimer = window.setTimeout(() => {
      hideTimer = undefined;
      revealed.value = false;
    }, HIDE_DELAY);
  }

  function onPointerMove(event: PointerEvent) {
    lastY = event.clientY;
    if (!fullscreen()) {
      if (revealed.value) hide();
      return;
    }
    const target =
      event.target instanceof Element
        ? event.target
        : document.elementFromPoint(event.clientX, event.clientY);
    const overMenu = !!target?.closest('[data-system-menu-bar], [data-system-popover]');
    if (event.clientY <= EDGE_HEIGHT || overMenu || panelOpen()) {
      clearHide();
      revealed.value = true;
      return;
    }
    scheduleHide();
  }

  function onPointerLeave() {
    if (!panelOpen()) scheduleHide();
  }

  function onBlur() {
    hide();
  }

  watch([fullscreen, fullscreenId], () => {
    if (!fullscreen()) hide();
    else if (lastY <= EDGE_HEIGHT) {
      clearHide();
      revealed.value = true;
    } else hide();
  });

  watch(panelOpen, (open) => {
    if (!open && fullscreen() && lastY > EDGE_HEIGHT) scheduleHide();
  });

  function start() {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('blur', onBlur);
  }

  function stop() {
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('blur', onBlur);
    hide();
  }

  return { revealed, start, stop };
}
