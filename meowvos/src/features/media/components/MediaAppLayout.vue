<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import type { Translate } from '@/i18n';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { isPopupEscape } from '@/shared/windows/popupFocus';
import {
  mediaSidebarState,
  useMediaSidebarPreferences,
  type MediaSidebarApp,
} from '../sidebarState';
import MediaArtworkBackground from './MediaArtworkBackground.vue';
import '../mediaApp.css';

const props = defineProps<{
  loading?: boolean;
  isForeground?: () => boolean;
  artwork?: string;
  mediaId?: string;
  live?: boolean;
  app: MediaSidebarApp;
  t: Translate;
}>();
// 标题栏由窗口宿主管理，整扇窗口只绘制一层封面底色。
const container = useTemplateRef<HTMLElement>('container');
const frame = shallowRef<HTMLElement | null>(null);
const state = mediaSidebarState(props.app);
useMediaSidebarPreferences(state);
const sidebarVisible = computed(() => (state.narrow ? state.drawerOpen : state.sidebarOpen));
const drawerVisible = computed(() => state.narrow && state.drawerOpen);
const sidebarId = computed(() => `${props.app}-app-sidebar`);
let root: HTMLElement | null = null;
let keyTarget: HTMLElement | null = null;
let observer: ResizeObserver | undefined;

function measure() {
  const width = container.value?.clientWidth ?? 0;
  state.narrow = width > 0 && width <= 720;
  if (!state.narrow) state.drawerOpen = false;
}

function restoreFocus() {
  void nextTick(() =>
    frame.value
      ?.querySelector<HTMLElement>(`[data-sidebar-action="${props.app}"]`)
      ?.focus({ preventScroll: true }),
  );
}

function closeDrawer() {
  state.drawerOpen = false;
}

function onKeydown(event: KeyboardEvent) {
  if (!isPopupEscape(event) || !(props.isForeground?.() ?? true) || !drawerVisible.value) return;
  event.preventDefault();
  event.stopPropagation();
  closeDrawer();
}

watch(
  () => state.drawerOpen,
  (open, wasOpen) => {
    if (open) {
      void nextTick(
        () =>
          drawerVisible.value &&
          (props.isForeground?.() ?? true) &&
          root
            ?.querySelector<HTMLElement>('.media-app-sidebar button')
            ?.focus({ preventScroll: true }),
      );
    } else if (wasOpen && (props.isForeground?.() ?? true)) {
      restoreFocus();
    }
  },
);

watch(
  () => props.isForeground?.(),
  (active) => {
    if (active === false) closeDrawer();
  },
);

onMounted(() => {
  root = container.value ?? null;
  frame.value = root?.closest<HTMLElement>('[data-window-frame]') ?? null;
  keyTarget = frame.value ?? root;
  measure();
  if (root && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure);
    observer.observe(root);
  }
  keyTarget?.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  keyTarget?.removeEventListener('keydown', onKeydown);
});
</script>
<template>
  <div
    ref="container"
    class="media-app-container"
    :data-narrow="state.narrow ? '' : undefined"
    :data-sidebar="sidebarVisible"
  >
    <Teleport :to="frame ?? 'body'" :disabled="!frame">
      <MediaArtworkBackground class="media-window-tint" widget :src="artwork" :live="live" />
    </Teleport>
    <div class="media-app-layout">
      <div class="media-app-content">
        <button
          v-if="drawerVisible"
          type="button"
          class="media-drawer-backdrop"
          :aria-label="t('media.hideSidebar')"
          @click="closeDrawer"
        />
        <Transition name="media-sidebar">
          <aside
            v-show="sidebarVisible"
            v-reveal-scrollbar
            :id="sidebarId"
            class="media-app-sidebar desktop-app-scroll"
            :aria-label="t('media.sidebar')"
            :inert="sidebarVisible ? undefined : true"
          >
            <slot name="sidebar" />
          </aside>
        </Transition>
        <section class="media-app-main" :inert="drawerVisible ? true : undefined">
          <header class="media-app-toolbar"><slot name="toolbar" /></header>
          <div class="media-app-body" :aria-busy="loading || undefined"><slot /></div>
        </section>
      </div>
      <div class="media-app-footer" :inert="drawerVisible ? true : undefined">
        <slot name="player" />
        <Transition name="media-disperse">
          <span v-if="mediaId" :key="mediaId" class="media-glints" aria-hidden="true">
            <i
              v-for="n in 12"
              :key="n"
              :style="{
                '--x': ((n * 13) % 37) + 'px',
                '--y': ((n * 23) % 39) + 'px',
                '--rise': -(((n * 9) % 32) + 16) + 'px',
                '--drift': ((n * 17) % 40) - 12 + 'px',
              }"
            />
          </span>
        </Transition>
      </div>
    </div>
  </div>
</template>
<style scoped>
.media-app-container {
  position: relative;
  isolation: isolate;
  container: media-app / size;
  width: 100%;
  height: 100%;
  min-height: 0;
  min-width: 0;
}
.media-app-layout {
  display: grid;
  --media-inset: clamp(16px, 2.4cqw, 32px);
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
  min-height: 0;
  color: var(--text);
}
.media-app-content {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.media-app-sidebar {
  position: absolute;
  z-index: 2;
  inset-block: 0;
  inset-inline-start: 0;
  width: var(--media-sidebar-width);
  min-width: 0;
  min-height: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
}
.media-sidebar-enter-active,
.media-sidebar-leave-active {
  transition:
    opacity var(--media-panel-duration) var(--ease-out),
    transform var(--media-panel-duration) var(--ease-out);
}
.media-sidebar-leave-active {
  pointer-events: none;
}
.media-sidebar-enter-from,
.media-sidebar-leave-to {
  opacity: 0;
  transform: translateX(-14px);
}
/* 宽窗侧栏随正文让出的空间同步裁剪揭示，不改变底色也不与正文重叠。 */
@container media-app (min-width: 721px) {
  .media-app-sidebar {
    clip-path: inset(0);
  }
  .media-sidebar-enter-active,
  .media-sidebar-leave-active {
    background: transparent;
    transition: clip-path var(--media-panel-duration) var(--ease-out);
  }
  .media-sidebar-enter-from,
  .media-sidebar-leave-to {
    opacity: 1;
    transform: none;
    clip-path: inset(0 100% 0 0);
  }
}
.media-drawer-backdrop {
  position: absolute;
  inset: 0;
  z-index: 1;
  border: 0;
  padding: 0;
  background: var(--meowv-os-scrim);
}
.media-app-main {
  position: relative;
  isolation: isolate;
  display: grid;
  flex: 1 1 auto;
  grid-template-rows: auto minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  margin-inline-start: 0;
  transition: margin-inline-start var(--media-panel-duration) var(--ease-out);
}
.media-app-container[data-sidebar='true']:not([data-narrow]) .media-app-main {
  margin-inline-start: var(--media-sidebar-width);
}
.media-app-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 62px;
  padding: 10px var(--media-inset);
}
.media-app-body {
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.media-app-footer {
  position: relative;
  grid-column: 1 / -1;
  min-width: 0;
}
.media-app-container :deep(button:focus-visible) {
  background-color: var(--meowv-os-focus);
}
@container media-app (max-width:720px) {
  .media-app-layout {
    grid-template-rows: minmax(0, 1fr) auto;
  }
  .media-app-sidebar {
    width: min(288px, calc(100% - 38px));
    padding-top: 10px;
    box-shadow: var(--glass-shadow);
    background: var(--surface);
  }
  .media-app-container[data-sidebar='true']:not([data-narrow]) .media-app-main {
    margin-inline-start: 0;
  }
  .media-app-toolbar {
    padding: 6px 12px;
    min-height: 46px;
  }
}

.media-app-sidebar :deep(.media-nav) {
  display: grid;
  gap: 3px;
  padding: var(--space-4) 10px;
  grid-template-columns: minmax(0, 1fr);
}
.media-app-sidebar :deep(.media-nav-heading) {
  color: var(--text-muted);
  font-size: var(--text-caption-size);
  font-weight: 600;
  padding: 0 10px 6px;
}
.media-app-sidebar :deep(.media-nav-item) {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--radius-control-compact);
  background: transparent;
  color: var(--text-secondary);
  font-size: var(--text-control-size);
  text-align: start;
  cursor: pointer;
  white-space: nowrap;
}
.media-app-sidebar :deep(.media-nav-item:hover),
.media-app-sidebar :deep(.media-nav-item.is-open) {
  background: var(--meowv-os-hover);
  color: var(--text);
}
.media-app-sidebar :deep(.media-nav-item.is-active) {
  background: color-mix(in srgb, var(--meowv-os-selected) 76%, transparent);
  color: var(--text);
  font-weight: 600;
}
.media-app-body :deep(.media-row) {
  border-radius: var(--radius-control-compact);
  cursor: pointer;
  transition: background-color var(--duration-normal) var(--ease-out);
}
.media-app-body :deep(.media-row:hover) {
  background: var(--meowv-os-hover);
}
.media-app-body :deep(.media-row[aria-current='true']) {
  background: color-mix(in srgb, var(--meowv-os-selected) 55%, transparent);
}
.media-app-sidebar :deep(.media-nav-item:focus-visible),
.media-app-body :deep(.media-row:focus-visible) {
  background-color: var(--meowv-os-focus);
}
.media-app-body :deep(.media-row-copy) {
  display: grid;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.media-app-body :deep(.media-row-copy > *) {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.media-app-body :deep(.media-row-copy strong) {
  font-size: var(--text-body-size);
  font-weight: var(--font-weight-medium);
}
.media-app-body :deep(.media-row-copy small) {
  font-size: var(--text-caption-size);
  color: var(--text-secondary);
}
.media-app-footer :deep(.media-player) {
  display: grid;
  align-items: center;
  gap: 14px;
  padding: 10px var(--media-inset);
}
.media-app-footer :deep(.media-player-now) {
  display: flex;
  gap: 12px;
  align-items: center;
  min-width: 0;
}
.media-app-footer :deep(.media-player-copy) {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.media-app-footer :deep(.media-player-copy > *) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.media-app-footer :deep(.media-player-copy strong) {
  font-size: var(--text-body-size);
  font-weight: 600;
}
.media-app-footer :deep(.media-player-copy small) {
  font-size: var(--text-caption-size);
  color: var(--media-secondary);
}
@container media-app (max-width:720px) {
  .media-app-layout {
    --media-inset: 12px;
  }
  .media-app-sidebar :deep(.media-nav) {
    display: flex;
    padding: 5px 10px;
    overflow: auto hidden;
    scrollbar-width: none;
  }
  .media-app-sidebar :deep(.media-nav-heading) {
    display: none;
  }
  .media-app-sidebar :deep(.media-nav-item) {
    min-height: 34px;
    flex: none;
    padding: 4px 9px;
    gap: 6px;
  }
  .media-app-footer :deep(.media-player) {
    padding: 7px 12px;
    gap: 6px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .media-app-body :deep(.media-row) {
    transition: none;
  }
}

.media-window-tint.media-artwork-background {
  background: var(--surface);
  --media-panel-alpha: 72%;
  box-shadow: none;
}
.media-app-footer :deep(.media-player-now .media-artwork) {
  box-shadow: 0 3px 12px #1013201a;
}
.media-glints {
  position: absolute;
  left: var(--media-inset);
  top: calc(50% - 20px);
  pointer-events: none;
  width: 46px;
  height: 46px;
}
@media (prefers-reduced-motion: no-preference) {
  .media-disperse-leave-active {
    transition: opacity 0.68s ease;
    opacity: 1;
  }
  .media-disperse-leave-to {
    opacity: 0;
  }
  .media-disperse-leave-active i {
    position: absolute;
    left: var(--x);
    top: var(--y);
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 0 5px rgb(255 255 255 / 15%);
    animation: disperse 0.62s ease-out forwards;
  }
  @keyframes disperse {
    to {
      transform: translate(var(--drift), var(--rise)) scale(0.2);
      opacity: 0;
    }
  }
}
</style>
