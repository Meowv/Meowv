<script setup lang="ts">
import { onMounted, shallowRef, useTemplateRef } from 'vue';
import MediaArtworkBackground from './MediaArtworkBackground.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
defineProps<{ loading?: boolean; artwork?: string; mediaId?: string; live?: boolean }>();
// 标题栏由窗口宿主管理，整扇窗口只绘制一层封面底色。
const container = useTemplateRef<HTMLElement>('container');
const frame = shallowRef<HTMLElement | null>(null);
onMounted(() => {
  frame.value = container.value?.closest<HTMLElement>('[data-window-frame]') ?? null;
});
</script>
<template>
  <div ref="container" class="media-app-container">
    <Teleport :to="frame ?? 'body'" :disabled="!frame">
      <MediaArtworkBackground class="media-window-tint" widget :src="artwork" :live="live" />
    </Teleport>
    <div class="media-app-layout">
      <aside v-reveal-scrollbar class="media-app-sidebar desktop-app-scroll">
        <slot name="sidebar" />
      </aside>
      <section class="media-app-main">
        <header class="media-app-toolbar"><slot name="toolbar" /></header>
        <div class="media-app-body" :aria-busy="loading || undefined"><slot /></div>
      </section>
      <div class="media-app-footer">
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
  grid-template-columns: clamp(202px, 21cqw, 240px) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
  min-height: 0;
  color: var(--text);
}
.media-app-sidebar {
  min-width: 0;
  min-height: 0;
  border-inline-end: 1px solid var(--meowv-os-divider);
  overflow: hidden auto;
  overscroll-behavior: contain;
}
.media-app-main {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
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
  background: linear-gradient(
    to bottom,
    transparent,
    color-mix(in srgb, var(--surface) 74%, transparent) min(28%, 140px)
  );
}
.media-app-footer {
  position: relative;
  grid-column: 1 / -1;
  min-width: 0;
}
.media-app-container :deep(button:focus-visible),
.media-app-container :deep(input:focus-visible) {
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: -2px;
}
@container media-app (max-width:720px) {
  .media-app-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
  }
  .media-app-sidebar {
    border-inline-end: 0;
    border-bottom: 1px solid var(--meowv-os-divider);
  }
  .media-app-toolbar {
    padding: 6px 12px;
    min-height: 46px;
  }
}

.media-app-sidebar :deep(.media-nav) {
  display: grid;
  gap: 3px;
  padding: 18px 10px;
  grid-template-columns: minmax(0, 1fr);
}
.media-app-sidebar :deep(.media-nav-heading) {
  color: var(--text-muted);
  font-size: 12px;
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
  border-radius: 9px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 13px;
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
  border-radius: 10px;
  cursor: pointer;
  transition: background-color 160ms ease;
}
.media-app-body :deep(.media-row:hover) {
  background: var(--meowv-os-hover);
}
.media-app-body :deep(.media-row[aria-current='true']) {
  background: color-mix(in srgb, var(--meowv-os-selected) 55%, transparent);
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
  font-size: 14px;
  font-weight: 550;
}
.media-app-body :deep(.media-row-copy small) {
  font-size: 12px;
  color: var(--text-secondary);
}
.media-app-footer :deep(.media-player) {
  display: grid;
  align-items: center;
  gap: 14px;
  padding: 10px var(--media-inset);
  border-top: 1px solid var(--meowv-os-divider);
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
  font-size: 14px;
  font-weight: 600;
}
.media-app-footer :deep(.media-player-copy small) {
  font-size: 12px;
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
    box-shadow: 0 0 5px #fff;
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
