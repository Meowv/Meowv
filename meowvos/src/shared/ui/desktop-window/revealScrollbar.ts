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
    element.addEventListener('scroll', reveal, { passive: true });
    cleanup.set(element, () => {
      element.removeEventListener('scroll', reveal);
      clearTimeout(timer);
    });
  },
  unmounted(element) {
    cleanup.get(element)?.();
    cleanup.delete(element);
  },
};
