<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  reactive,
  ref,
  watch,
  type CSSProperties,
} from 'vue';
import { DOCK_DEFAULTS, dockMetrics, type DockPreferences } from '@/domain/dock';
import { APP_REGISTRY, getSystemApp, isSystemAppId, WALLPAPER_APP } from '@/domain/systemApps';
import { featureWindow } from '@/app/registry';
import type {
  AppLauncherHost,
  DockEntry,
  DockPin,
  WindowGateway,
  WindowOpenOptions,
  WindowView,
  WindowViewSource,
} from '@/contracts/windows';
import type { WindowFiles } from '@/contracts/files';
import type { Translate } from '@/i18n';
import type { WindowPlacement, WindowRect } from '@/shared/windows/geometry';
import { showToast } from '@/shared/composables/useToast';
import {
  composedClosest,
  deepActiveElement,
  isPopupEscape,
  restorePopupFocus,
} from '@/shared/windows/popupFocus';
import {
  createWindowCommandRegistry,
  WINDOW_COMMAND_REGISTRY,
  type WindowCommand,
  type WindowCommandTarget,
} from '@/shared/windows/commands';
import { useWindowsStore, type WindowInstance } from './windows';
import WindowDock from './WindowDock.vue';
import WindowFrame from './WindowFrame.vue';
import { useDockMotion } from './useDockMotion';
import StageRail from './StageRail.vue';
import {
  stageGeometry,
  stageGroupRect,
  stageThumbnailStyle,
  stageThumbnailSlots,
  stageWindowRects,
} from './stageGeometry';
import { useStageManager } from './useStageManager';
import { useStageDrag, type StageDragSource, type StageDrop } from './useStageDrag';

const props = defineProps<{
  t: Translate;
  addNoteWidget?: (id: string) => boolean;
  addCenterNoteWidget?: (id: string) => boolean;
  appLauncher?: AppLauncherHost;
  windowFiles?: (instance: WindowViewSource) => WindowFiles | undefined;
  resolveWindow?: (window: WindowViewSource) => WindowView | undefined;
  suspended?: boolean;
  inert?: boolean;
  dockDisabled?: boolean;
  dockPreferences?: DockPreferences;
  dockMagnificationPreview?: boolean;
  dockInteraction?: boolean;
  dockPins?: readonly DockPin[];
  dockDropIndex?: number;
  dockDraggingKey?: string | null;
  dockFaviconBaseUrl?: string;
  suppressDockClick?: () => boolean;
  stageEnabled?: boolean;
  stageAutoHide?: boolean;
  menuBarInset?: number;
}>();
const emit = defineEmits<{
  activatePin: [id: string, trigger: HTMLElement];
  dragPin: [id: string, event: PointerEvent];
  unpin: [id: string];
}>();
const windows = useWindowsStore();
const host = ref<HTMLElement | null>(null);
const dock = computed(() => props.dockPreferences ?? DOCK_DEFAULTS);
const stage = useStageManager(windows);
const railRevealed = ref(false);
const railScroll = ref(0);
const railEmphasis = ref<string>();
const stageFilled = ref(new Set<string>());
const stageZoomed = ref(new Set<string>());
const dockRef = ref<InstanceType<typeof WindowDock> | null>(null);
const motion = useDockMotion(
  host,
  () => dock.value.dockMinimizeEffect,
  (key, restoring) => dockRef.value?.motionTarget(key, restoring),
);
const hasDock = computed(() => !!props.dockPins || dockEntries.value.length > 0);
const bottomInset = computed(() => {
  if (!hasDock.value || dock.value.dockAutoHide) return 0;
  return dockRef.value?.inset ?? dockMetrics(dock.value.dockSize).inset;
});
const returnFocus = new Map<string, HTMLElement>();
const contentFocus = new Map<string, HTMLElement>();
const closing = new Set<string>();
/** 正在播放退场动画的窗口；动画结束后才真正关闭。 */
const exiting = reactive(new Set<string>());
const exitTimers = new Map<string, number>();
const nativeFullscreen = ref(false);
const commandEpoch = ref(0);
const commandRegistry = createWindowCommandRegistry(
  (id) => !nativeFullscreenObscuresDesktop() && !closing.has(id) && isForegroundWindow(id),
  () => commandEpoch.value,
  windowControlCommands,
  () => showToast(props.t('menuBar.commandFailed'), { kind: 'warning' }),
);
provide(WINDOW_COMMAND_REGISTRY, commandRegistry);
function nativeFullscreenObscuresDesktop(): boolean {
  const element = document.fullscreenElement;
  if (!element) return false;
  // 浏览器把整张桌面全屏时顶栏仍在；视频等局部进入顶层时则不能派发。
  const desktop = host.value?.closest('[data-desktop-root]');
  return !desktop || !element.contains(desktop);
}
function syncNativeFullscreen() {
  nativeFullscreen.value = nativeFullscreenObscuresDesktop();
}

const windowGateway: WindowGateway = {
  isOpen: windows.isOpen,
  openWindow,
  closeWindow: requestClose,
  activateWindow,
  openFeature: openFeatureWindow,
  minimizeWindow: (id) => minimizeWindow(id, false),
};

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function cancelExit(id: string): void {
  const timer = exitTimers.get(id);
  if (timer !== undefined) window.clearTimeout(timer);
  exitTimers.delete(id);
  exiting.delete(id);
}

function requestClose(id: string, fromDock = false): void {
  if (closing.has(id) || exiting.has(id)) return;
  const view = renderedWindows.value.find((entry) => entry.instance.id === id)?.view;
  const instance = windows.get(id);
  const finish = () => {
    if (!instance || windows.get(id) !== instance) return;
    if (!view?.exitAnimation || prefersReducedMotion()) {
      closeWindow(id, fromDock);
      return;
    }
    exiting.add(id);
    exitTimers.set(
      id,
      window.setTimeout(() => {
        exitTimers.delete(id);
        exiting.delete(id);
        if (windows.get(id) === instance) closeWindow(id, fromDock);
      }, view.exitAnimation),
    );
  };
  const beforeClose = view?.beforeClose;
  if (!beforeClose) {
    finish();
    return;
  }
  closing.add(id);
  void Promise.resolve()
    .then(beforeClose)
    .then(
      (allowed) => {
        if (allowed !== false) finish();
      },
      () => {
        if (windows.get(id) === instance) {
          showToast(
            props.t(instance?.featureId === 'note-detail' ? 'notes.saveFailed' : 'files.write'),
            { kind: 'error' },
          );
        }
      },
    )
    .finally(() => closing.delete(id));
}

// 打开窗口时若焦点来自鼠标，关闭后用安静焦点归还，避免桌面图标出现键盘焦点背景。

function frameFor(id: string): HTMLElement | null | undefined {
  return host.value?.querySelector<HTMLElement>(`[data-window-id="${CSS.escape(id)}"]`);
}

/** 逐窗口的外框内联样式：隐藏时让出桌面，退场时把时长交给动画变量。 */
function frameOverrides(
  instance: WindowInstance,
  view: WindowView | undefined,
): CSSProperties | undefined {
  const style: CSSProperties = {};
  if (view?.hidden) style.visibility = 'hidden';
  if (exiting.has(instance.id) && view?.exitAnimation) {
    Object.assign(style, { '--window-exit-duration': `${view.exitAnimation}ms` });
  }
  return Object.keys(style).length ? style : undefined;
}

function desktopLauncherRect(key: string): DOMRect | undefined {
  const launcher = host.value
    ?.closest('[data-desktop-root]')
    ?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(key)}"]`);
  if (launcher?.closest('[inert]')) return undefined;
  const rect = (
    launcher?.querySelector<HTMLElement>('[data-icon-tile]') ?? launcher
  )?.getBoundingClientRect();
  return rect?.width && rect.height ? rect : undefined;
}

function focusFrame(id: string, restoreContent = false): void {
  void nextTick(() => {
    if (props.suspended || props.inert || windows.visible.at(-1)?.id !== id) return;
    const frame = frameFor(id);
    if (!frame || frame.closest('[inert]') || frame.contains(document.activeElement)) return;
    const previous = restoreContent ? contentFocus.get(id) : undefined;
    const initial = frame.querySelector<HTMLElement>('[data-window-initial-focus]');
    const target =
      initial ??
      (previous?.isConnected &&
      composedClosest(previous, '[data-window-frame]') === frame &&
      !composedClosest(previous, '[inert]')
        ? previous
        : frame);
    target.focus({ preventScroll: true });
  });
}

function openWindow(
  id: string,
  title: string,
  placement: WindowPlacement,
  payloadId?: string,
  options?: WindowOpenOptions,
): void {
  // 退场动画期间再次打开：撤销关闭，让已有实例回到前台。
  if (exitTimers.has(id)) cancelExit(id);
  const sourceId = options?.replaceId;
  const opening = !windows.isOpen(id);
  const launchKey = options?.stageKey ?? payloadId;
  if (opening) {
    const previousTrigger = sourceId ? returnFocus.get(sourceId) : undefined;
    const trigger = previousTrigger ?? deepActiveElement();
    if (
      trigger instanceof HTMLElement &&
      trigger !== document.body &&
      (!sourceId || composedClosest(trigger, '[data-window-frame]') !== frameFor(sourceId))
    ) {
      returnFocus.set(id, trigger);
    }
  }
  if (sourceId) {
    motion.forget(sourceId);
    returnFocus.delete(sourceId);
    contentFocus.delete(sourceId);
  }
  if (windows.get(id)?.minimized || motion.departing.value.has(id)) {
    const existing = windows.get(id);
    if (existing) {
      existing.payloadId = payloadId;
      existing.widgetSourceId = options?.widgetSourceId;
    }
    activateWindow(id);
    return;
  }
  windows.open(id, title, placement, payloadId, options);
  const instance = windows.get(id);
  if (instance && windows.stageMode && stage.canManage(instance)) stage.activate();
  if (
    !windows.stageMode &&
    opening &&
    launchKey &&
    options?.modal === false &&
    !dockBlocked.value
  ) {
    motion.restore(
      id,
      launchKey,
      () => frameFor(id),
      desktopLauncherRect(launchKey),
      () => focusFrame(id, true),
    );
  } else focusFrame(id, true);
}

function restoreAfterHide(trigger?: HTMLElement, dockId?: string): void {
  const nextTop = windows.visible.at(-1);
  void nextTick(() => {
    if (props.suspended || props.inert || windows.visible.at(-1)?.id !== nextTop?.id) return;
    const dockButton = dockId
      ? host.value?.querySelector<HTMLElement>(`[data-dock-window="${CSS.escape(dockId)}"]`)
      : undefined;
    const fallback = nextTop
      ? frameFor(nextTop.id)
      : host.value?.closest<HTMLElement>('[data-desktop-root]');
    const preferred =
      nextTop &&
      windows.isModal(nextTop) &&
      composedClosest(trigger, '[data-window-frame]') !== fallback
        ? fallback
        : undefined;
    const target = [preferred, trigger, dockButton, fallback].find(
      (candidate) =>
        candidate?.isConnected && !composedClosest(candidate, '[inert], [data-window-minimized]'),
    );
    // 目标可能是图标、Dock 按钮或桌面根，统一走安静焦点逻辑，避免误触发键盘焦点高亮。
    restorePopupFocus(target);
  });
}

function closeWindow(id: string, fromDock = false): void {
  cancelExit(id);
  for (const child of windows.instances
    .filter((instance) => instance.parentId === id)
    .map((instance) => instance.id))
    closeWindow(child);
  motion.forget(id);
  stageFilled.value.delete(id);
  stageZoomed.value.delete(id);
  const active =
    frameFor(id)?.contains(document.activeElement) ||
    (windows.activeModal?.id === id && !props.suspended);
  const trigger = returnFocus.get(id);
  returnFocus.delete(id);
  contentFocus.delete(id);
  windows.close(id);
  if (active || fromDock) restoreAfterHide(trigger);
}

function minimizeWindow(id: string, moveFocus = true, dockKey?: string): boolean {
  const instance = windows.get(id);
  const entry = dockEntries.value.find((item) => item.windowId === id);
  const key = dockKey ?? entry?.key ?? instance?.stageKey;
  if (
    !instance ||
    instance.minimized ||
    motion.departing.value.has(id) ||
    !key ||
    (!entry && !dockKey && !isSystemAppId(key)) ||
    dockBlocked.value
  )
    return false;
  const complete = () => {
    const active = windows.visible.at(-1)?.id === id;
    windows.minimize(id);
    if (moveFocus || active) restoreAfterHide(entry ? undefined : returnFocus.get(id), id);
  };
  if (presentations.value.get(id)?.preview) complete();
  else
    motion.minimize(
      id,
      key,
      () => frameFor(id),
      entry ? undefined : desktopLauncherRect(key),
      complete,
    );
  return true;
}

function minimizeDesktopWindows(): void {
  if (stageDrag.consumeClick()) return;
  windows.activateDesktop();
  if (windows.stageMode) {
    stage.desktopShown.value = true;
    return;
  }
  for (const instance of windows.visible) {
    if (!windows.isModal(instance)) minimizeWindow(instance.id, false);
  }
}

function activateWindow(id: string, fromFrame = false): boolean {
  const instance = windows.get(id);
  if (!instance) return false;
  // Frame-originated clicks are ordinary content interactions. They must not
  // switch the Stage Manager workspace or raise the window into another group.
  if (windows.stageMode && fromFrame) {
    if (
      !props.suspended &&
      (!windows.activeModal || windows.activeModal.id === id) &&
      foregroundWindows.value.some(({ instance }) => instance.id === id)
    )
      windows.setActiveWindow(id);
    return true;
  }
  if (!props.suspended && (!windows.activeModal || windows.activeModal.id === id)) {
    const useStage = windows.stageMode && stage.canManage(instance);
    const departing = motion.departing.value.has(id);
    if (departing && fromFrame) return true;
    const show = instance.minimized || departing;
    const entry =
      show && !dockBlocked.value
        ? dockEntries.value.find((item) => item.windowId === id)
        : undefined;
    const restoreKey =
      show && !dockBlocked.value
        ? (entry?.key ?? (isSystemAppId(instance.stageKey) ? instance.stageKey : undefined))
        : undefined;
    if (useStage && !fromFrame) stage.activate();
    if (windows.visible.at(-1)?.id !== id) windows.activate(id);
    else windows.setActiveWindow(id);
    if (restoreKey) {
      motion.restore(
        id,
        restoreKey,
        () => frameFor(id),
        entry ? undefined : desktopLauncherRect(restoreKey),
        () => focusFrame(id, true),
      );
    }
    if (!restoreKey && !motion.locked.value.has(id)) focusFrame(id, true);
  }
  return true;
}

function activateFromDock(entry: DockEntry, trigger: HTMLElement): void {
  if (dockBlocked.value || props.suppressDockClick?.()) return;
  if (!entry.windowId) {
    emit('activatePin', entry.key, trigger);
    return;
  }
  if (entry.minimized) {
    for (const id of dockKeyWindowIds(entry.key)) {
      if (windows.get(id)?.minimized) activateWindow(id);
    }
    return;
  }
  activateWindow(entry.windowId);
}

function dismissNoStageRail(event: PointerEvent): void {
  if (event.target instanceof Element && event.target.closest('[data-no-stage]'))
    railRevealed.value = false;
}

function noteContentFocus(id: string, event: FocusEvent): void {
  const target = event.composedPath()[0];
  if (
    target instanceof HTMLElement &&
    target !== event.currentTarget &&
    !composedClosest(target, '[data-window-header]')
  )
    contentFocus.set(id, target);
}

function rememberContentFocus(id: string, event: FocusEvent): void {
  noteContentFocus(id, event);
  if (windows.stageMode || windows.visible.at(-1)?.id !== id) activateWindow(id, true);
  else windows.setActiveWindow(id);
}

const renderedWindows = computed(() =>
  [...windows.ordered]
    .sort(
      (a, b) =>
        Number(windows.isModal(a)) - Number(windows.isModal(b)) ||
        Number(!!a.pinned) - Number(!!b.pinned),
    )
    .map((instance, index) => ({
      instance,
      z: (index + 1) * 3,
      view: props.resolveWindow?.(instance) ?? featureView(instance),
    })),
);
const modalZ = computed(
  () => renderedWindows.value.find(({ instance }) => instance.id === windows.activeModal?.id)?.z,
);
const dockZ = computed(
  () => renderedWindows.value.filter(({ instance }) => !windows.isModal(instance)).length * 3 + 1,
);

const dockEntries = computed<DockEntry[]>(() => {
  const byId = new Map(renderedWindows.value.map((entry) => [entry.instance.id, entry]));
  const running = new Map(
    windows.instances.flatMap((instance) => {
      const item = byId.get(instance.id)?.view?.dock;
      return item
        ? [[item.key, { ...item, windowId: instance.id, minimized: instance.minimized }] as const]
        : [];
    }),
  );
  const pinned = (props.dockPins ?? []).map((pin) => {
    const active = running.get(pin.key);
    running.delete(pin.key);
    return { ...pin, ...active, pinned: true };
  });
  const entries = [
    ...pinned,
    ...[...running.values()].filter((entry) => entry.showUnpinned || !isSystemAppId(entry.key)),
  ];
  return entries.map((entry) =>
    props.appLauncher && isSystemAppId(entry.key)
      ? { ...entry, desktopShortcut: props.appLauncher.hasShortcut(entry.key) }
      : entry,
  );
});

function dockKeyWindowIds(key: string): string[] {
  return renderedWindows.value
    .filter(({ instance, view }) => view?.dock?.key === key || instance.stageKey === key)
    .map(({ instance }) => instance.id);
}

function hideApp(key: string): void {
  for (const id of dockKeyWindowIds(key)) {
    const instance = windows.get(id);
    if (instance && !windows.isModal(instance)) minimizeWindow(id, false, key);
  }
}

function quitApp(key: string): void {
  for (const id of dockKeyWindowIds(key)) requestClose(id, true);
}

const dockBlocked = computed(
  () => !!windows.activeModal || !!props.suspended || !!props.dockDisabled,
);
watch(dockBlocked, (blocked) => {
  if (blocked) {
    motion.cancelAll();
    stageDrag.cancel();
  }
});

// A desktop item may be removed or replaced while its window is open or minimized.
watch(renderedWindows, (entries) => {
  for (const { instance, view } of entries) {
    if (!windows.isModal(instance) && !view) closeWindow(instance.id);
  }
});

const geometry = computed(() =>
  stageGeometry(windows.viewport, bottomInset.value, props.menuBarInset),
);
const railVisible = computed(
  () =>
    (!props.stageAutoHide && windows.viewport.width >= 480) ||
    railRevealed.value ||
    stage.desktopShown.value ||
    !!stageDrag.preview.value,
);
const edgeRevealBlocked = computed(() => {
  const top = windows.visible.at(-1);
  return top?.featureId === 'notes' || top?.featureId === 'note-detail';
});
const groupLayouts = computed(
  () =>
    new Map(
      stage.groups.value.map((group) => {
        const workspace = geometry.value.workspace;
        const wallpaperGroup = group.windows.some(
          (instance) => instance.stageKey === WALLPAPER_APP.id,
        );
        const rectangles = wallpaperGroup
          ? group.windows.map((instance) => instance.rect)
          : stageWindowRects(
              group.windows.map((instance) =>
                stageZoomed.value.has(instance.id)
                  ? instance.placement.initialRect(windows.viewport)
                  : instance.rect,
              ),
              workspace,
            );
        const filling = group.windows.findIndex(
          ({ id }) => group.leader.id === id && stageFilled.value.has(id),
        );
        if (filling >= 0) rectangles[filling] = workspace;
        return [group.id, { rectangles, bounds: stageGroupRect(rectangles) }] as const;
      }),
    ),
);
const railSlots = computed(() =>
  stageThumbnailSlots(
    stage.recentGroups.value.map((group) => groupLayouts.value.get(group.id)!.bounds),
    geometry.value,
    railScroll.value,
  ),
);
const railItems = computed(() =>
  stage.recentGroups.value.map((group, index) => ({
    id: group.id,
    count: group.windows.length,
    icons: group.windows.map(
      ({ id }) =>
        renderedWindows.value.find((entry) => entry.instance.id === id)?.view?.dock?.icon ??
        'default',
    ),
    slot: railSlots.value[index]!,
    title: group.windows
      .map(
        ({ id, title }) =>
          renderedWindows.value.find((entry) => entry.instance.id === id)?.view?.title ?? title,
      )
      .join('、'),
  })),
);

interface StagePresentation {
  rect: WindowRect;
  preview: boolean;
  filled?: boolean;
  covered?: boolean;
  style: CSSProperties;
}

const presentations = computed(() => {
  const entries = new Map<string, StagePresentation>();
  const { rail } = geometry.value;
  const wallpaperFullscreen = windows.get('wallpaper')?.fullscreen === true;
  for (const group of stage.groups.value) {
    if (wallpaperFullscreen && group.windows.some((window) => window.stageKey === WALLPAPER_APP.id))
      continue;
    const { rectangles, bounds } = groupLayouts.value.get(group.id)!;
    const preview = group.id !== stage.activeGroup.value?.id;
    const index = stage.recentGroups.value.findIndex((item) => item.id === group.id);
    const slot = railSlots.value[index];
    const filling = stageFilled.value.has(group.leader.id);
    const shown =
      !!slot && railVisible.value && slot.y + slot.height > rail.y && slot.y < rail.y + rail.height;
    group.windows.forEach((window, windowIndex) => {
      const rect = rectangles[windowIndex]!;
      entries.set(window.id, {
        rect,
        preview,
        filled: filling && window.id === group.leader.id,
        covered: filling && window.id !== group.leader.id,
        style:
          preview && slot
            ? stageThumbnailStyle(rect, bounds, slot, shown, railEmphasis.value === group.id)
            : { transform: 'none', opacity: 1 },
      });
    });
  }
  return entries;
});

const stageEntries = computed(() =>
  renderedWindows.value.map((entry) => {
    const presentation = presentations.value.get(entry.instance.id);
    const drag = stageDrag.preview.value;
    const dragged =
      !!drag &&
      (drag.source.kind === 'window'
        ? drag.source.id === entry.instance.id
        : stage.groups.value
            .find((group) => group.id === drag.source.id)
            ?.windows.some((window) => window.id === entry.instance.id));
    if (!presentation || !dragged || !drag) return { ...entry, presentation };
    return {
      ...entry,
      z: dockZ.value + 2,
      presentation: {
        ...presentation,
        style: {
          ...presentation.style,
          transform: `translate3d(${drag.dx}px, ${drag.dy}px, 0) ${presentation.style.transform === 'none' ? '' : presentation.style.transform}`,
          pointerEvents: 'none' as const,
          transition: 'none',
          opacity: 0.96,
        },
      },
    };
  }),
);

function resolveStageDrop(source: StageDragSource, event: PointerEvent): StageDrop {
  if (dockBlocked.value || !windows.stageMode) return undefined;
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  if (hit?.closest('[data-system-menu-bar], [data-system-popover]')) return undefined;
  const previewId = hit?.closest<HTMLElement>('[data-stage-group]')?.dataset.stageGroup;
  if (previewId) return source.id === previewId ? undefined : { group: previewId };
  if (source.kind === 'window' && hit?.closest('[data-stage-rail]')) return { separate: true };

  const { workspace } = geometry.value;
  const { clientX: x, clientY: y } = event;
  if (
    source.kind === 'group' &&
    x >= workspace.x &&
    x <= workspace.x + workspace.width &&
    y >= workspace.y &&
    y <= workspace.y + workspace.height &&
    !hit?.closest('[data-window-dock], [data-control-center]')
  ) {
    return stage.activeGroup.value ? { group: stage.activeGroup.value.id } : { workspace: true };
  }
  return undefined;
}

function commitStageDrop(source: StageDragSource, drop: NonNullable<StageDrop>): void {
  const window = source.kind === 'window' ? windows.get(source.id) : undefined;
  if ('separate' in drop) {
    const leader = window ? stage.separate(window) : undefined;
    if (leader) activateWindow(leader.id);
    return;
  }
  if ('workspace' in drop) {
    const sourceGroup = stage.groups.value.find((group) => group.id === source.id);
    if (sourceGroup) activateWindow(sourceGroup.leader.id);
    return;
  }
  const target = stage.groups.value.find((group) => group.id === drop.group);
  if (!target) return;
  const sourceGroup = stage.groups.value.find((group) => group.id === source.id);
  const participants = window ? [window] : sourceGroup ? stage.members(sourceGroup) : [];
  stage.merge(participants, target);
  activateWindow(target.leader.id);
}

const stageDrag = useStageDrag(resolveStageDrop, commitStageDrop);
watch(
  () => !!props.stageEnabled,
  (enabled) => {
    motion.cancelAll();
    stageDrag.cancel();
    windows.stageMode = enabled;
    if (!enabled) {
      stageFilled.value.clear();
      stageZoomed.value.clear();
    }
    if (!enabled) {
      for (const instance of windows.instances) {
        if (windows.isModal(instance) && instance.minimized) windows.activate(instance.id);
      }
    }
    railScroll.value = 0;
    railRevealed.value = false;
  },
);
const stageDropGroup = computed(() => {
  const drop = stageDrag.target.value;
  return drop && 'group' in drop ? drop.group : undefined;
});

function grabStageGroup(id: string, event: PointerEvent): void {
  const entry = railItems.value.find((item) => item.id === id);
  if (entry && !dockBlocked.value)
    stageDrag.begin({ kind: 'group', id, title: entry.title }, event);
}

function grabStageWindow(instance: WindowInstance, event: PointerEvent): void {
  if (
    !dockBlocked.value &&
    !instance.stageLocked &&
    !presentations.value.get(instance.id)?.preview
  ) {
    const title = renderedWindows.value.find(({ instance: window }) => window.id === instance.id)
      ?.view?.title;
    stageDrag.begin({ kind: 'window', id: instance.id, title: title ?? instance.title }, event);
    railRevealed.value = true;
  }
}

function activateStageGroup(id: string, event?: MouseEvent): void {
  if (dockBlocked.value || (event?.detail !== 0 && stageDrag.consumeClick())) return;
  const group = stage.groups.value.find((entry) => entry.id === id);
  if (group) activateWindow(group.leader.id);
}

function closeStageGroup(id: string): void {
  if (dockBlocked.value) return;
  const group = stage.groups.value.find((entry) => entry.id === id);
  if (!group) return;
  stageDrag.cancel();
  for (const instance of stage.members(group)) requestClose(instance.id);
  const active = stage.activeGroup.value?.leader;
  if (active) focusFrame(active.id, true);
  else host.value?.closest<HTMLElement>('[data-desktop-root]')?.focus({ preventScroll: true });
}

function groupFromKeyboard(id: string): void {
  if (dockBlocked.value || !stage.activeGroup.value) return;
  commitStageDrop({ kind: 'group', id, title: '' }, { group: stage.activeGroup.value.id });
}

function featureView(instance: WindowInstance): WindowView | undefined {
  const { id, payloadId } = instance;
  const entry = featureWindow(instance.featureId ?? id);
  if (!entry) return undefined;
  const key = typeof entry.titleKey === 'function' ? entry.titleKey(payloadId) : entry.titleKey;
  const title = props.t(key);
  const active = entry.context?.({
    id,
    payloadId,
    t: props.t,
    windows: windowGateway,
    suspended: props.suspended,
    visible:
      !props.suspended &&
      !instance.minimized &&
      !stage.desktopShown.value &&
      (!windows.stageMode ||
        !stage.canManage(instance) ||
        !!stage.activeGroup.value?.windows.some((window) => window.id === id)),
    isForeground: () => windows.get(id) === instance && isForegroundWindow(id),
    addNoteWidget: instance.widgetSourceId ? props.addCenterNoteWidget : props.addNoteWidget,
    addNoteWidgetLabel: instance.widgetSourceId ? props.t('menuBar.addNoteWidget') : undefined,
    appLauncher: props.appLauncher,
    files: entry.files ? props.windowFiles?.(instance) : undefined,
  });
  return {
    title,
    component: entry.component,
    customTitle: entry.customTitle,
    desktopApp: entry.desktopApp,
    props: {
      ...entry.props?.(props.t, payloadId),
      ...(id === 'wallpaper' ? { windows: windowGateway } : {}),
      ...active?.props,
    },
    dock:
      entry.stage && (entry.floating || windows.stageMode)
        ? {
            ...entry.stage,
            key: entry.instanceId ? id : entry.stage.key,
            title: active?.title ?? title,
            showUnpinned: entry.showInDock,
          }
        : undefined,
    ...active,
  };
}

function openFeatureWindow(id: string, payloadId?: string, widgetSourceId?: string): boolean {
  const entry = featureWindow(id);
  const instanceId = entry?.instanceId ? entry.instanceId(payloadId) : id;
  if (!entry || !instanceId || (entry.files && closing.has(instanceId))) return false;
  const key = typeof entry.titleKey === 'function' ? entry.titleKey(payloadId) : entry.titleKey;
  openWindow(instanceId, props.t(key), entry.placement, payloadId, {
    featureId: id,
    modal: !entry.floating,
    widgetSourceId,
    stageKey: entry.instanceId ? instanceId : entry.stage?.key,
    stageManaged: entry.placement.stageManaged ?? !!entry.stage,
  });
  return true;
}

watch(bottomInset, windows.setDockInset, { immediate: true });
watch(() => props.menuBarInset ?? 0, windows.setMenuBarInset, { immediate: true });

function measure(): void {
  motion.cancelAll();
  stageDrag.cancel();
  windows.setViewport({ width: window.innerWidth, height: window.innerHeight });
}

function toggleStageFlag(flags: Set<string>, id: string): void {
  if (!flags.delete(id)) flags.add(id);
}

function canFill(instance: WindowInstance): boolean {
  return (
    instance.placement.maximizable ??
    (!isSystemAppId(instance.stageKey) || instance.stageKey === WALLPAPER_APP.id)
  );
}

function resizeTo(
  id: string,
  width: number,
  height: number,
  minimum?: WindowPlacement['minimum'],
): void {
  const instance = windows.get(id);
  if (!instance || instance.minimized || instance.fullscreen) return;
  const { rect } = instance;
  if (minimum) instance.placement = { ...instance.placement, minimum };
  motion.transitionRect(id, frameFor(id), () => {
    windows.setRect(id, { x: rect.x + rect.width - width, y: rect.y, width, height });
  });
}

function fullscreenLabel(instance: WindowInstance, filled?: boolean): string {
  if (filled || instance.maximizedFrom) return props.t('window.restore');
  if (instance.placement.maximizeToFullscreen && instance.fullscreen && !instance.flush)
    return props.t('window.fullscreen');
  return props.t(instance.fullscreen ? 'window.restore' : 'window.fullscreen');
}

const previewWindowId = ref<string>();
const previewWindow = computed(() =>
  previewWindowId.value
    ? foregroundWindows.value.find(
        ({ instance, presentation }) => !presentation && instance.id === previewWindowId.value,
      )
    : undefined,
);

function startWindowDrag(instance: WindowInstance): void {
  if (instance.maximizedFrom) {
    // 仅在起拖时切换尺寸，后续移动继续跟随指针，不中断还原动画。
    motion.transitionRect(instance.id, frameFor(instance.id), () =>
      windows.setMaximized(instance.id),
    );
  } else motion.cancelLayout(instance.id);
}

function maximizeAtTop(instance: WindowInstance, origin: WindowRect): void {
  if (!canFill(instance) || presentations.value.has(instance.id)) return;
  motion.transitionRect(instance.id, frameFor(instance.id), () =>
    windows.setMaximized(instance.id, origin),
  );
}

function toggleFill(instance: WindowInstance): void {
  if (!canFill(instance)) return;
  if (instance.placement.compact) return;
  motion.transitionRect(instance.id, frameFor(instance.id), () => {
    if (instance.maximizedFrom) return windows.setMaximized(instance.id);
    if (instance.stageKey === WALLPAPER_APP.id) {
      windows.setFullscreen(instance.id, !instance.fullscreen);
      stageFilled.value.delete(instance.id);
      return;
    }
    if (instance.placement.maximizeToFullscreen) {
      stageFilled.value.delete(instance.id);
      if (instance.fullscreen) windows.setFullscreen(instance.id, false);
      else {
        windows.setFullscreen(instance.id, true);
        windows.setFlushFullscreen(instance.id, true);
      }
      return;
    }
    if (presentations.value.has(instance.id)) {
      toggleStageFlag(stageFilled.value, instance.id);
      return;
    }
    windows.setFullscreen(instance.id, !instance.fullscreen);
  });
}

function onTitleDoubleClick(instance: WindowInstance): void {
  if (stageDrag.consumeClick()) return;
  switch (dock.value.titleDoubleClick) {
    case 'fill':
      toggleFill(instance);
      break;
    case 'zoom':
      if (instance.placement.compact) break;
      motion.transitionRect(instance.id, frameFor(instance.id), () => {
        if (presentations.value.has(instance.id)) {
          stageFilled.value.delete(instance.id);
          toggleStageFlag(stageZoomed.value, instance.id);
        } else windows.toggleZoom(instance.id);
      });
      break;
    case 'minimize':
      minimizeWindow(instance.id);
      break;
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (
    props.suspended ||
    props.inert ||
    (props.dockDisabled && !windows.activeModal) ||
    !isPopupEscape(event)
  )
    return;
  const topmost = windows.visible.at(-1);
  if (
    topmost &&
    (windows.isModal(topmost) || frameFor(topmost.id)?.contains(document.activeElement))
  ) {
    event.preventDefault();
    requestClose(topmost.id);
  }
}

onMounted(() => {
  windows.stageMode = !!props.stageEnabled;
  measure();
  window.addEventListener('resize', measure);
  window.addEventListener('keydown', onKeydown);
  syncNativeFullscreen();
  document.addEventListener('fullscreenchange', syncNativeFullscreen);
  document.addEventListener('pointerdown', dismissNoStageRail, true);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', measure);
  window.removeEventListener('keydown', onKeydown);
  document.removeEventListener('fullscreenchange', syncNativeFullscreen);
  document.removeEventListener('pointerdown', dismissNoStageRail, true);
  for (const timer of exitTimers.values()) window.clearTimeout(timer);
  exitTimers.clear();
  exiting.clear();
  windows.stageMode = false;
  windows.setMenuBarInset(0);
  windows.activateDesktop();
});

const desktopCovered = computed(
  () =>
    !!windows.activeModal ||
    stageEntries.value.some(
      ({ instance, presentation }) =>
        !instance.minimized &&
        !presentation?.preview &&
        (instance.fullscreen || (!presentation && instance.maximizedFrom) || presentation?.filled),
    ),
);

const foregroundWindows = computed(() =>
  stageEntries.value.filter(
    ({ instance, presentation, view }) =>
      !instance.minimized && !presentation?.preview && !presentation?.covered && !view?.hidden,
  ),
);
const activeWindow = computed(() => {
  if (!windows.activeWindowId) return undefined;
  return (
    foregroundWindows.value.find(({ instance }) => instance.id === windows.activeWindowId) ??
    foregroundWindows.value.at(-1)
  );
});
// 可见但不在最前台的窗口可以保留内容，不能接管键盘。保留回调以避免与
// renderedWindows / stageEntries 的计算形成循环；功能窗口在处理事件时查询。
function isForegroundWindow(id: string): boolean {
  if (props.suspended || props.inert || exiting.has(id) || motion.locked.value.has(id))
    return false;
  const modal = windows.activeModal;
  if (!modal && (props.dockDisabled || stage.desktopShown.value)) return false;
  return (
    (modal?.id ?? activeWindow.value?.instance.id) === id &&
    foregroundWindows.value.some(({ instance }) => instance.id === id)
  );
}

watch(
  () => activeWindow.value?.instance.id,
  (id) => {
    if (id) windows.setActiveWindow(id);
    else windows.activateDesktop();
  },
);

function owningApp(instance: WindowInstance) {
  const feature = instance.featureId && featureWindow(instance.featureId);
  const appKey = (feature && feature.stage?.key) || instance.stageKey;
  return (
    (appKey && getSystemApp(appKey)) ||
    APP_REGISTRY.find((app) => app.windowId === (instance.featureId ?? instance.id))
  );
}

const activeApp = computed(() => {
  let instance = activeWindow.value?.instance;
  while (instance) {
    const app = owningApp(instance);
    if (app) return app;
    instance = instance.parentId ? (windows.get(instance.parentId) ?? undefined) : undefined;
  }
  return undefined;
});

function windowControlCommands(id: string): WindowCommand[] {
  const match = stageEntries.value.find(({ instance }) => instance.id === id);
  if (!match) return [];
  const { instance, view, presentation } = match;
  const controls: WindowCommand[] = [
    {
      id: 'window.close',
      section: 'window',
      label: props.t('window.close'),
      icon: 'close',
      invoke: () => requestClose(id),
    },
  ];
  if (view?.dock)
    controls.push({
      id: 'window.minimize',
      section: 'window',
      label: props.t('window.minimize'),
      icon: 'minimize',
      invoke: () => {
        minimizeWindow(id);
      },
    });
  if (!instance.placement.compact && canFill(instance))
    controls.push({
      id: 'window.fill',
      section: 'window',
      label: fullscreenLabel(instance, presentation?.filled),
      icon: 'maximize',
      invoke: () => toggleFill(instance),
    });
  const app = owningApp(instance);
  if (!app) return controls;
  const peers = renderedWindows.value.filter(
    ({ instance: peer, view: peerView }) =>
      peer.id !== id &&
      owningApp(peer)?.id === app.id &&
      !windows.isModal(peer) &&
      !peerView?.hidden &&
      !exiting.has(peer.id),
  );
  for (const peer of peers) {
    const sibling = peer.instance;
    controls.push({
      id: 'window.activate:' + sibling.id,
      section: 'window',
      label: commandRegistry.title(sibling.id) ?? peer.view?.title ?? sibling.title,
      icon: 'layout',
      invoke: () => {
        if (windows.get(sibling.id) === sibling) activateWindow(sibling.id);
      },
    });
  }
  return controls;
}

const menuOwner = computed(() => {
  const id = activeWindow.value?.instance.id;
  return id &&
    activeApp.value &&
    !nativeFullscreen.value &&
    !windows.activeModal &&
    isForegroundWindow(id)
    ? id
    : undefined;
});
// 即便在同一个事件循环中切走再切回，也不能重新激活先前打开的菜单。
watch(
  [menuOwner, nativeFullscreen, () => activeWindow.value?.instance],
  () => {
    commandEpoch.value++;
  },
  { flush: 'sync' },
);
const activeCommands = computed<WindowCommandTarget | undefined>(() => {
  const id = menuOwner.value;
  if (!id) return undefined;
  const instance = windows.get(id);
  return {
    id,
    recentFiles: instance ? props.windowFiles?.(instance)?.recentFiles : undefined,
    entries: () => commandRegistry.entries(id),
    open: () => (menuOwner.value === id ? commandRegistry.open(id) : undefined),
  };
});

function flushWindow(instance: WindowInstance, view: WindowView | undefined): boolean {
  return !!(view?.flushFullscreen || instance.flush || instance.stageKey === WALLPAPER_APP.id);
}

const trueFullscreenWindowId = computed(() => {
  const front = foregroundWindows.value.at(-1);
  return front &&
    !front.presentation &&
    front.instance.fullscreen &&
    flushWindow(front.instance, front.view)
    ? front.instance.id
    : undefined;
});
const trueFullscreen = computed(() => !!trueFullscreenWindowId.value);
// 临时隐藏不改变布局预留量，避免窗口和 Dock 相互推挤。
const dockCovered = computed(() => {
  const bounds = dockRef.value?.bounds;
  if (dock.value.dockAutoHide) return false;
  return foregroundWindows.value.some(({ instance, presentation }) => {
    if (presentation || instance.fullscreen || instance.placement.compact) return false;
    if (instance.maximizedFrom) return true;
    if (!bounds?.bottom) return false;
    const { x, y, width, height } = instance.rect;
    return (
      x < bounds.right && x + width > bounds.left && y < bounds.bottom && y + height > bounds.top
    );
  });
});
const dockPreferences = computed(() =>
  trueFullscreen.value || dockCovered.value ? { ...dock.value, dockAutoHide: true } : dock.value,
);

defineExpose({
  dockInset: bottomInset,
  desktopCovered,
  activeApp,
  activeCommands,
  trueFullscreen,
  trueFullscreenWindowId,
  stageDragging: stageDrag.preview,
  openFeatureWindow,
  openWindow,
  closeWindow,
  activateWindow,
  minimizeDesktopWindows,
  resizeTo,
});
</script>

<template>
  <div
    ref="host"
    v-show="!suspended"
    :inert="inert || undefined"
    class="pointer-events-none fixed inset-0 z-[250]"
    data-window-host
  >
    <button
      v-if="windows.activeModal && modalZ !== undefined"
      type="button"
      class="pointer-events-auto absolute inset-0 animate-fadeIn cursor-default bg-[var(--meowv-os-scrim)] backdrop-blur-[2px]"
      :style="{ zIndex: modalZ - 1 }"
      :aria-label="t('window.close')"
      data-window-backdrop
      tabindex="-1"
      @click="requestClose(windows.activeModal.id)"
    />
    <div
      v-if="previewWindow"
      aria-hidden="true"
      class="window-maximize-preview"
      data-maximize-preview
      :style="{ top: (menuBarInset ?? 0) + 'px', zIndex: previewWindow.z }"
    />
    <WindowFrame
      v-for="{ instance, view, z, presentation } in stageEntries"
      v-show="!presentation?.covered && !instance.minimized"
      :key="instance.id"
      :id="instance.id"
      :title="view?.title ?? instance.title"
      :close-label="t('window.close')"
      :fullscreen-label="fullscreenLabel(instance, presentation?.filled)"
      :minimize-label="view?.dock ? t('window.minimize') : undefined"
      :window-id="instance.id"
      :custom-title="view?.customTitle"
      :desktop-app="view?.desktopApp"
      :minimum="instance.placement.minimum"
      :bottom-inset="bottomInset"
      :rect="presentation?.rect ?? instance.rect"
      :stage-style="presentation?.style"
      :data-stage-view="
        presentation ? (presentation.preview ? 'thumbnail' : 'workspace') : undefined
      "
      :aria-hidden="presentation?.preview ? true : undefined"
      :fullscreen="instance.fullscreen || !!presentation?.filled"
      :maximized-from="presentation ? undefined : instance.maximizedFrom"
      :flush-fullscreen="flushWindow(instance, view)"
      :maximizable="canFill(instance)"
      :resizable="!instance.placement.compact"
      :content-sized="instance.placement.contentSized"
      :header-style="view?.headerStyle"
      :title-style="view?.titleStyle"
      :frame-style="view?.frameStyle"
      :exiting="exiting.has(instance.id)"
      :tinted-header="view?.tintedHeader"
      :show-edit="!!view?.edit"
      :edit-label="view?.edit?.label"
      :strong-glass="view?.strongGlass"
      :minimized="instance.minimized"
      :custom-enter-animation="!!view?.dock || !!presentation"
      :borderless="!!view?.dock"
      :modal="windows.isModal(instance)"
      :data-window-motion-hidden="motion.concealed.value.has(instance.id) ? '' : undefined"
      :style="frameOverrides(instance, view)"
      :inert="
        view?.hidden ||
        presentation?.preview ||
        presentation?.covered ||
        instance.minimized ||
        motion.locked.value.has(instance.id) ||
        (windows.activeModal && windows.activeModal.id !== instance.id)
          ? ''
          : undefined
      "
      :z="z"
      :viewport="windows.movementViewport(instance.placement)"
      @maximize="maximizeAtTop(instance, $event)"
      @maximize-preview="previewWindowId = $event ? instance.id : undefined"
      @drag-start="startWindowDrag(instance)"
      @move="windows.setRect(instance.id, $event)"
      @resize="
        motion.cancelLayout(instance.id);
        windows.setRect(instance.id, $event);
      "
      @focus="activateWindow(instance.id, true)"
      @focusin="rememberContentFocus(instance.id, $event)"
      @focusout="noteContentFocus(instance.id, $event)"
      @close="requestClose(instance.id)"
      @minimize="minimizeWindow(instance.id)"
      @title-double-click="onTitleDoubleClick(instance)"
      @toggle-fullscreen="toggleFill(instance)"
      @edit="view?.edit?.run()"
      @stage-grab="grabStageWindow(instance, $event)"
    >
      <template v-if="view?.titleAction && view.titleActionStart" #title-actions-start>
        <component :is="view.titleAction.component" v-bind="view.titleAction.props" />
      </template>
      <template
        v-if="(view?.titleAction && !view.titleActionStart) || view?.titleActions?.length"
        #title-actions
      >
        <component
          v-if="view?.titleAction && !view.titleActionStart"
          :is="view.titleAction.component"
          v-bind="view.titleAction.props"
        />
        <component
          v-for="(action, index) in view?.titleActions"
          :key="index"
          :is="action.component"
          v-bind="action.props"
        />
      </template>
      <component
        v-if="view"
        :is="view.component"
        :key="view.key"
        v-bind="view.props"
        v-on="view.listeners ?? {}"
        @close="requestClose(instance.id)"
        @open-auth="openFeatureWindow('auth')"
        @open-wallpaper="openFeatureWindow('wallpaper')"
      />
    </WindowFrame>
    <StageRail
      v-if="windows.stageMode"
      :items="railItems"
      :geometry="geometry"
      :visible="railVisible"
      :hidden="trueFullscreen"
      :disabled="dockBlocked"
      :edge-reveal-blocked="edgeRevealBlocked"
      :dropping="stageDropGroup"
      :drag="stageDrag.preview.value"
      :style="{ zIndex: stageDrag.preview.value ? dockZ + 3 : dockZ - 1 }"
      :t="t"
      @reveal="railRevealed = $event"
      @scroll="railScroll = $event"
      @emphasis="railEmphasis = $event"
      @close="closeStageGroup"
      @activate="activateStageGroup"
      @grab="grabStageGroup"
      @group="groupFromKeyboard"
    />
    <WindowDock
      ref="dockRef"
      v-if="hasDock"
      :entries="dockEntries"
      :preferences="dockPreferences"
      :preview-magnification="dockMagnificationPreview"
      :viewport-width="windows.viewport.width"
      :hold-open="!!dockInteraction || motion.flying.value > 0"
      :drop-index="dockDropIndex"
      :dragging-key="dockDraggingKey"
      :favicon-base-url="dockFaviconBaseUrl"
      :active-id="
        windows.stageMode && !windows.activeModal
          ? stage.activeGroup.value?.leader.id
          : windows.visible.at(-1)?.id
      "
      :disabled="dockBlocked"
      :inert="dockBlocked ? '' : undefined"
      :style="{ zIndex: dockZ }"
      :t="t"
      @activate="activateFromDock"
      @hide="(key) => !dockBlocked && hideApp(key)"
      @drag-pin="(key, event) => !dockBlocked && emit('dragPin', key, event)"
      @unpin="(key) => !dockBlocked && emit('unpin', key)"
      @pin="(key) => !dockBlocked && appLauncher?.togglePin(key)"
      @quit="(key) => !dockBlocked && quitApp(key)"
    />
  </div>
</template>

<style scoped>
.window-maximize-preview {
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: 14px;
  border: 2px solid rgb(255 255 255 / 88%);
  background: rgb(255 255 255 / 15%);
  box-shadow:
    inset 0 0 0 1px rgb(0 0 0 / 12%),
    0 0 0 1px rgb(0 0 0 / 16%);
}

@media (prefers-reduced-motion: no-preference) {
  .window-maximize-preview {
    animation: preview-expand 160ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  @keyframes preview-expand {
    from {
      opacity: 0;
      transform: scale(0.965);
    }
  }
}
</style>
