import { computed, inject, watch } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { Translate } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import type { WidgetCardProps } from '../contract';
import { createPoetrySession, landscapeSample, sample, type Poem } from './poetry';

const sessions = new WeakMap<ScopedStorage, ReturnType<typeof createPoetrySession>>();
function sessionFor(storage: ScopedStorage) {
  let session = sessions.get(storage);
  if (!session) {
    session = createPoetrySession(storage);
    sessions.set(storage, session);
  }
  return session;
}

export async function copyPoem(poem: Poem, t: Translate) {
  try {
    await navigator.clipboard.writeText(poem.content);
    showToast(t('widget.poetry.copied'), { kind: 'success' });
  } catch {
    showToast(t('widget.poetry.copyFailed'), { kind: 'error' });
  }
}

export function useCopyPoetry(t: Translate) {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  return () => {
    const storage = boot?.scopeStorage.value;
    void copyPoem(storage ? (sessions.get(storage)?.state.poem ?? sample) : sample, t);
  };
}

export function usePoetry(props: Pick<WidgetCardProps, 'preview' | 'item' | 'timeZone' | 't'>) {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const session = computed(() => {
    const storage = !props.preview && boot?.scopeStorage.value;
    return storage ? sessionFor(storage) : undefined;
  });
  const state = computed(() => session.value?.state);
  const poem = computed(
    () =>
      state.value?.poem ??
      (props.preview && props.item.widgetSize === 'large' ? landscapeSample : sample),
  );
  const frequency = computed(() => {
    const config = props.item.widgetConfig;
    return config?.widgetType === 'poetry' ? (config.refresh ?? 'period') : 'period';
  });
  function refresh(force = false) {
    return session.value?.refresh(frequency.value, props.timeZone, force);
  }
  watch(
    [session, frequency, () => props.timeZone],
    ([active], _, cleanup) => {
      if (!active) return;
      let timer: ReturnType<typeof setTimeout>;
      function tick() {
        clearTimeout(timer);
        if (document.hidden) return;
        void refresh();
        timer = setTimeout(tick, 60000 - (Date.now() % 60000));
      }
      tick();
      document.addEventListener('visibilitychange', tick);
      window.addEventListener('online', tick);
      cleanup(() => {
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', tick);
        window.removeEventListener('online', tick);
      });
    },
    { immediate: true },
  );
  function toggle(value: Poem) {
    void session.value
      ?.toggle(value)
      .catch(() => showToast(props.t('widget.poetry.storage'), { kind: 'error' }));
  }
  const saved = (value: Poem) =>
    state.value?.favorites.some((item) => item.id === value.id) ?? false;
  return { state, poem, refresh, toggle, saved };
}
