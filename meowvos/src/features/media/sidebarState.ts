import { computed, inject, reactive, watch } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { Translate } from '@/i18n';

export type MediaSidebarApp = 'music' | 'radio';

export interface MediaSidebarState {
  app: MediaSidebarApp;
  sidebarOpen: boolean;
  drawerOpen: boolean;
  narrow: boolean;
  userChanged: boolean;
  setSidebar: (open: boolean) => void;
  closeDrawer: () => void;
  hydrate: (open: boolean) => void;
}

/** 顶部“显示”只提供现有导航的另一个入口，不接管状态或播放器。 */
export function mediaSidebarViewCommand(app: MediaSidebarApp, t: Translate) {
  const state = mediaSidebarState(app);
  const expanded = state.narrow ? state.drawerOpen : state.sidebarOpen;
  return {
    id: 'view.toggle-sidebar',
    section: 'view',
    label:
      app === 'radio'
        ? t(expanded ? 'radio.hideRegions' : 'radio.showRegions')
        : t(expanded ? 'common.hideSidebar' : 'common.showSidebar'),
    icon: 'layout-sidebar',
    expanded,
    controls: `${app}-app-sidebar`,
    invoke: () => state.setSidebar(!(state.narrow ? state.drawerOpen : state.sidebarOpen)),
  } as const;
}

const STORAGE_KEY = 'media-sidebar';
const states = new Map<MediaSidebarApp, MediaSidebarState>();
const writes = new WeakMap<ScopedStorage, Promise<void>>();

export function mediaSidebarState(app: MediaSidebarApp): MediaSidebarState {
  const existing = states.get(app);
  if (existing) return existing;
  const state = reactive<MediaSidebarState>({
    app,
    sidebarOpen: true,
    drawerOpen: false,
    narrow: typeof window !== 'undefined' && window.innerWidth <= 720,
    userChanged: false,
    setSidebar(open) {
      if (state.narrow) state.drawerOpen = open;
      else {
        state.sidebarOpen = open;
        state.userChanged = true;
      }
    },
    closeDrawer() {
      state.drawerOpen = false;
    },
    hydrate(open) {
      if (!state.userChanged) state.sidebarOpen = open;
    },
  });
  states.set(app, state);
  return state;
}

function readPreference(stored: Record<string, unknown> | null, app: MediaSidebarApp): boolean {
  const value =
    stored && typeof stored === 'object' && !Array.isArray(stored) ? stored[app] : undefined;
  return typeof value === 'boolean' ? value : true;
}

function persist(target: ScopedStorage, app: MediaSidebarApp, open: boolean): void {
  const write = (writes.get(target) ?? Promise.resolve())
    .then(async () => {
      const stored = await target.getJson<Record<string, unknown>>(STORAGE_KEY).catch(() => null);
      const next: Record<string, unknown> =
        stored && typeof stored === 'object' && !Array.isArray(stored) ? { ...stored } : {};
      next[app] = open;
      await target.setJson(STORAGE_KEY, next);
    })
    .catch(() => {});
  writes.set(target, write);
}

/** 侧栏展开状态按账号作用域持久化；窄窗口的抽屉状态不持久化。 */
export function useMediaSidebarPreferences(state: MediaSidebarState): void {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const storage = computed(() => boot?.scopeStorage.value ?? null);
  let ready = false;

  watch(
    storage,
    async (target, _, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      ready = false;
      state.userChanged = false;
      const stored = target
        ? await target.getJson<Record<string, unknown>>(STORAGE_KEY).catch(() => null)
        : null;
      if (!current) return;
      state.hydrate(readPreference(stored, state.app));
      ready = true;
    },
    { immediate: true },
  );

  watch(
    () => state.sidebarOpen,
    (open) => {
      if (!ready) return;
      const target = storage.value;
      if (target) persist(target, state.app, open);
    },
  );
}
