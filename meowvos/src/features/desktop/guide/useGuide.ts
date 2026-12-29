import { computed, ref, watch, type InjectionKey } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { WindowGateway } from '@/contracts/windows';
import type { useWindowsStore } from '@/app/windows/windows';
import type { Translate } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { useMediaStore } from '@/features/media';
import { useWallpaperStore } from '@/features/wallpaper';
import type { WidgetSelection } from '@/features/widgets';
import { useDesktopStore } from '../stores/desktop';

export const addGuideWidget: InjectionKey<(selection: WidgetSelection) => Promise<boolean>> =
  Symbol('add-guide-widget');
export const steps = [
  'intro',
  'wallpaper',
  'widgets',
  'music',
  'explore',
  'notes',
  'apps',
] as const;
export const awards = [...steps, 'radio', 'preview', 'tools', 'practice'];
export const guideKey: InjectionKey<ReturnType<typeof useGuide>> = Symbol('guide');
const progressKey = 'guide-progress-v1';
const defaults = () => ({
  read: [] as string[],
  earned: [] as string[],
  seen: [] as string[],
  tips: false,
  tipsChosen: false,
  chapter: '',
  started: false,
  known: [] as string[],
  resume: -1,
});
export function useGuide(
  scope: () => ScopedStorage | null,
  windows: ReturnType<typeof useWindowsStore>,
  gateway: WindowGateway,
  t: Translate,
  practice: () => void,
  sample: () => void,
  blocked: () => boolean,
) {
  const query = ref('');
  const searching = ref(false);
  const desktop = useDesktopStore();
  const wallpaper = useWallpaperStore();
  const media = useMediaStore();
  const state = ref(defaults());
  const ready = ref(false);
  const page = ref(-1);
  const step = computed(() => steps[page.value]);
  const front = computed(() => windows.visible.at(-1)?.id);
  const running = computed(() => page.value >= 0);
  let writes = Promise.resolve();
  watch(
    scope,
    async (storage, _, cleanup) => {
      let valid = true;
      cleanup(() => (valid = false));
      ready.value = false;
      page.value = -1;
      query.value = '';
      searching.value = false;
      state.value = defaults();
      if (!storage) {
        ready.value = true;
        return;
      }
      await writes;
      const data = await storage
        .getJson<ReturnType<typeof defaults>>(progressKey)
        .catch(() => null);
      if (!valid) return;
      if (data) {
        for (const key of ['read', 'earned', 'seen', 'known'] as const) {
          if (Array.isArray(data[key]))
            state.value[key] = [...new Set(data[key].filter((x) => typeof x === 'string'))];
        }
        state.value.tips = data.tips === true;
        state.value.chapter = typeof data.chapter === 'string' ? data.chapter : '';
        state.value.tipsChosen = data.tipsChosen === true;
        state.value.started = data.started === true;
        if (Number.isInteger(data.resume) && steps[data.resume]) state.value.resume = data.resume;
      }
      ready.value = true;
    },
    { immediate: true },
  );
  watch(
    state,
    (value) => {
      const storage = scope();
      if (!ready.value || !storage) return;
      const snapshot = JSON.stringify(value);
      writes = writes
        .then(() => storage.set(progressKey, snapshot))
        .catch(() => {
          if (scope() === storage)
            showToast(t('guide.saveError'), { key: 'guide-save-error', kind: 'warning' });
        });
    },
    { deep: true, flush: 'sync' },
  );
  // 只在当前任务首次达成后推进。切换、暂停或离开桌面时取消等待。
  watch(
    [step, () => state.value.earned.includes(step.value ?? '')],
    ([id, done], [previous], cleanup) => {
      if (!id || id !== previous || !done || id === 'apps' || id === 'intro') return;
      const timer = setTimeout(() => {
        if (!blocked()) next();
      }, 1800);
      cleanup(() => clearTimeout(timer));
    },
  );
  function earn(id: string) {
    if (
      !ready.value ||
      state.value.earned.includes(id) ||
      (!state.value.started && !state.value.tips && id !== 'practice')
    )
      return;
    state.value.earned.push(id);
    if (id !== 'practice' && (running.value || state.value.tips))
      showToast(t('guide.award.' + id), { kind: 'success', key: 'guide-award' });
  }
  function open(id: string) {
    if (gateway.openFeature?.(id)) return true;
    showToast(t('guide.failed'), { kind: 'error' });
    return false;
  }
  function go(index: number) {
    if (index < 0 || index > steps.length) return;
    if (windows.get('guide')) windows.minimize('guide');
    page.value = index;
    state.value.resume = step.value ? index : -1;
  }
  function pause() {
    page.value = -1;
  }
  function browse() {
    pause();
    open('guide');
  }
  function start(index = 0) {
    if (!state.value.started && !state.value.tipsChosen) state.value.tips = true;
    state.value.started = true;
    go(index);
  }
  function train() {
    if (step.value === 'apps') state.value.resume = -1;
    pause();
    windows.minimize('guide');
    if (front.value && front.value !== 'apps') open('apps');
    practice();
  }
  function next() {
    if (step.value === 'intro') earn('intro');
    go(page.value + 1);
  }
  function launch() {
    const id = step.value;
    if (id && id !== 'intro') open(id);
  }
  watch(
    () =>
      !ready.value || (!state.value.started && !state.value.tips)
        ? null
        : desktop.flatItems.map((item) => ({
            id: item.id,
            type: item.type,
            widget: item.widgetType,
          })),
    (items, before) => {
      if (!items || !before || blocked()) return;
      const old = new Set(before.map((x) => x.id));
      for (const item of items) {
        if (old.has(item.id)) continue;
        if (item.type === 'widget') {
          earn('widgets');
          if (item.widget === 'stickyNote') earn('notes');
        }
        if (item.type === 'link') earn('explore');
      }
    },
  );
  watch(
    () => wallpaper.active.source,
    () => {
      if (!blocked() && front.value?.startsWith('wallpaper') && !wallpaper.waitingForDailyDefault)
        earn('wallpaper');
    },
  );
  watch(
    () => (media.phase === 'playing' ? media.item?.source : undefined),
    (id) => {
      if (id) earn(id);
    },
  );
  watch(front, (id) => {
    if (!id || !ready.value || blocked()) return;
    if (['apps', 'preview', 'tools'].includes(id)) earn(id);
    if (
      !state.value.tips ||
      running.value ||
      state.value.seen.includes(id) ||
      !['music', 'notes', 'tools', 'preview', 'radio', 'explore', 'widgets'].includes(id)
    )
      return;
    state.value.seen.push(id);
    showToast(t('guide.tip.' + id), { key: 'guide-tip', duration: 5000 });
  });
  function reset() {
    pause();
    state.value = {
      ...defaults(),
      known: state.value.known,
      tips: state.value.tips,
      tipsChosen: state.value.tipsChosen,
      seen: state.value.seen,
    };
  }
  return {
    query,
    searching,
    reset,
    state,
    ready,
    page,
    step,
    front,
    running,
    start,
    go,
    pause,
    browse,
    next,
    launch,
    train,
    sample,
    open,
    earn,
  };
}
