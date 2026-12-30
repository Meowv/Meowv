import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

export function usePopupHeaderGlow(header: Ref<HTMLElement | null>) {
  const glowRef = ref<HTMLElement | null>(null);
  let frame: number | null = null;
  let pointerX = 0;
  let hoverMotion: MediaQueryList | undefined;

  function moveGlow(event: PointerEvent): void {
    if (
      event.pointerType !== 'mouse' ||
      event.buttons !== 0 ||
      !hoverMotion?.matches ||
      !glowRef.value
    )
      return;
    pointerX = event.clientX;
    if (frame !== null) return;

    frame = requestAnimationFrame(() => {
      frame = null;
      if (!header.value || !glowRef.value) return;
      const x = pointerX - header.value.getBoundingClientRect().left;
      glowRef.value.style.transform = `translateX(${x}px)`;
      glowRef.value.setAttribute('data-active', '');
    });
  }

  function clearGlow(): void {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    glowRef.value?.removeAttribute('data-active');
  }

  onMounted(() => {
    hoverMotion = window.matchMedia?.(
      '(any-hover: hover) and (prefers-reduced-motion: no-preference)',
    );
    hoverMotion?.addEventListener('change', clearGlow);
    window.addEventListener('blur', clearGlow);
  });

  onBeforeUnmount(() => {
    hoverMotion?.removeEventListener('change', clearGlow);
    window.removeEventListener('blur', clearGlow);
    clearGlow();
  });

  return { glowRef, moveGlow, clearGlow };
}
