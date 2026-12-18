import { ref, shallowRef, watch, type Ref } from 'vue';
import { defaultT } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { nextMatch, revealMatch, type FindHit } from './find';
import type { Tab } from './documents';
export function useFind(
  active: Ref<Tab | undefined>,
  editors: Map<string, HTMLTextAreaElement>,
  find: Ref<string>,
  finding: Ref<boolean>,
  visible: Ref<boolean>,
  sourceVisible: Ref<boolean>,
  track: (tab: Tab) => void,
) {
  function findOnEnter(event: KeyboardEvent) {
    if (!visible.value || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    findNext();
  }
  const findMirror = ref<HTMLElement>();
  const match = shallowRef<FindHit>();
  watch([find, finding, () => active.value?.text], () => {
    match.value = undefined;
  });
  watch(
    [findMirror, active],
    ([mirror, tab], _, cleanup) => {
      const input = tab && editors.get(tab.id);
      if (!input || !mirror || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        if (match.value && visible.value) revealMatch(input, mirror, match.value);
      });
      observer.observe(input);
      cleanup(() => observer.disconnect());
    },
    { flush: 'post' },
  );
  function findNext() {
    const tab = active.value;
    if (!tab || !find.value || !sourceVisible.value) return;
    const input = editors.get(tab.id);
    if (!input) return;
    const hit = nextMatch(input.value, find.value, input.selectionEnd);
    match.value = hit;
    if (!hit) {
      showToast(defaultT('markdown.noMatch'));
      return;
    }
    input.focus({ preventScroll: true });
    input.setSelectionRange(hit.start, hit.end, input.selectionDirection);
    track(tab);
    if (findMirror.value) revealMatch(input, findMirror.value, hit);
  }
  return { match, findOnEnter, findNext, findMirror };
}
