import { onMounted, onScopeDispose, ref, type Ref } from 'vue';

const targets = new Map<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;
const documentVisible = ref(true);

function updateVisibility() {
  documentVisible.value = !document.hidden;
}

export function useMediaVisualActivity(target: Ref<HTMLElement | null>) {
  const onScreen = ref(true);
  let element: HTMLElement | null;
  onMounted(() => {
    element = target.value;
    if (!element) return;
    if (!targets.size) {
      updateVisibility();
      document.addEventListener('visibilitychange', updateVisibility);
    }
    targets.set(element, (visible) => {
      onScreen.value = visible;
    });
    if (typeof IntersectionObserver !== 'undefined') {
      observer ??= new IntersectionObserver((entries) => {
        for (const entry of entries) targets.get(entry.target)?.(entry.isIntersecting);
      });
      observer.observe(element);
    }
  });
  onScopeDispose(() => {
    if (!element) return;
    observer?.unobserve(element);
    targets.delete(element);
    if (targets.size) return;
    observer?.disconnect();
    observer = undefined;
    document.removeEventListener('visibilitychange', updateVisibility);
  });
  return { onScreen, documentVisible };
}
