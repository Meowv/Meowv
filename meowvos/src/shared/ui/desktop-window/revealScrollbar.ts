import type { ObjectDirective } from 'vue';

const cleanup = new WeakMap<HTMLElement, () => void>();

export const vRevealScrollbar: ObjectDirective<HTMLElement> = {
  mounted(element) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    function reveal() {
      element.dataset.scrolling = '';
      clearTimeout(timer);
      timer = setTimeout(() => {
        delete element.dataset.scrolling;
      }, 650);
    }
    const hint = () => {
      if (
        element.scrollHeight > element.clientHeight ||
        element.scrollWidth > element.clientWidth
      ) {
        reveal();
      }
    };
    const frame = requestAnimationFrame(hint);
    element.addEventListener('scroll', reveal, { passive: true });
    element.addEventListener('pointerleave', hint);
    cleanup.set(element, () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('scroll', reveal);
      element.removeEventListener('pointerleave', hint);
      clearTimeout(timer);
    });
  },
  unmounted(element) {
    cleanup.get(element)?.();
    cleanup.delete(element);
  },
};
