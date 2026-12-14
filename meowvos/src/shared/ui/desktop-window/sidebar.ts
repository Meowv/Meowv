import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { ScopedStorage } from '@/core/storage/scopedStorage';

export interface SidebarState {
  app: string;
  sidebarOpen: boolean;
  drawerOpen: boolean;
  narrow: boolean;
  userChanged: boolean;
  setSidebar: (open: boolean) => void;
  closeDrawer: () => void;
  hydrate: (open: boolean) => void;
}

const STORAGE_KEY = 'window-sidebar';
const states = new Map<string, SidebarState>();
const writes = new WeakMap<ScopedStorage, Promise<void>>();

export function windowSidebarState(app: string): SidebarState {
  const existing = states.get(app);
  if (existing) return existing;
  const state = reactive<SidebarState>({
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

function readPreference(stored: Record<string, unknown> | null, app: string): boolean {
  const value =
    stored && typeof stored === 'object' && !Array.isArray(stored) ? stored[app] : undefined;
  return typeof value === 'boolean' ? value : true;
}

function persist(target: ScopedStorage, app: string, open: boolean): void {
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
export function useWindowSidebarPreferences(state: SidebarState): void {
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

export interface CollapsibleSidebarOptions {
  app: string;
  root: MaybeRefOrGetter<HTMLElement | null | undefined>;
  narrowWidth?: number;
  enabled?: () => boolean;
}

/** 桌面双栏窗口共用的侧栏折叠、窄窗抽屉和焦点恢复。 */
export function useCollapsibleSidebar(options: CollapsibleSidebarOptions) {
  const state = windowSidebarState(options.app);
  useWindowSidebarPreferences(state);
  const enabled = options.enabled ?? (() => true);
  const root = () => toValue(options.root) ?? null;
  const sidebarVisible = computed(() =>
    enabled() ? (state.narrow ? state.drawerOpen : state.sidebarOpen) : true,
  );
  const drawerVisible = computed(() => enabled() && state.narrow && state.drawerOpen);
  const sidebarId = computed(() => `${options.app}-app-sidebar`);
  let observer: ResizeObserver | undefined;
  let keyTarget: HTMLElement | null = null;
  let frame: HTMLElement | null = null;

  function measure() {
    if (!enabled()) {
      state.narrow = false;
      state.drawerOpen = false;
      return;
    }
    const width = root()?.clientWidth ?? 0;
    state.narrow = width > 0 && width <= (options.narrowWidth ?? 720);
    if (!state.narrow) state.drawerOpen = false;
  }

  function closeDrawer() {
    state.drawerOpen = false;
  }

  function restoreFocus() {
    frame
      ?.querySelector<HTMLElement>(`[data-sidebar-action="${options.app}"]`)
      ?.focus({ preventScroll: true });
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !drawerVisible.value) return;
    event.preventDefault();
    event.stopPropagation();
    closeDrawer();
  }

  watch(
    () => state.drawerOpen,
    (open, wasOpen) => {
      if (open) {
        void nextTick(() => {
          root()
            ?.querySelector<HTMLElement>('.desktop-sidebar :is(input, button)')
            ?.focus({ preventScroll: true });
        });
      } else if (wasOpen) {
        restoreFocus();
      }
    },
  );

  watch(enabled, (on) => {
    if (on) measure();
    else {
      state.narrow = false;
      state.drawerOpen = false;
    }
  });

  onMounted(() => {
    if (!enabled()) return;
    const element = root();
    frame = element?.closest<HTMLElement>('[data-window-frame]') ?? null;
    keyTarget = frame ?? element;
    measure();
    if (element && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(element);
    }
    keyTarget?.addEventListener('keydown', onKeydown);
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    keyTarget?.removeEventListener('keydown', onKeydown);
  });

  return { state, sidebarVisible, drawerVisible, sidebarId, closeDrawer };
}
