<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { AppIcon, UiIcon } from '@/shared/icons';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import type { WidgetCardProps } from '../contract';
import { copyPoem, usePoetry } from './usePoetry';
import InkLandscape from './InkLandscape.vue';

const props = defineProps<WidgetCardProps>();
const { poem, state, refresh } = usePoetry(props);
const wide = computed(() => props.size === 'large');
const vertical = computed(
  () =>
    !wide.value &&
    props.item.widgetConfig?.widgetType === 'poetry' &&
    props.item.widgetConfig.variant === 'vertical',
);
const verse = computed(() => {
  const content = poem.value.content.trim();
  const parts = content.match(/[^，。！？；]+[，。！？；]*/gu);
  return parts && parts.length <= 4 ? parts.join('\n') : content;
});
const credit = computed(
  () => poem.value.origin.dynasty.replace(/代$/, '') + ' · ' + poem.value.origin.author,
);
const lines = ref<HTMLElement>();
let observer: ResizeObserver | undefined;
function fit() {
  const box = lines.value;
  if (!box?.clientWidth || !box.clientHeight) return;
  // 普通诗句使用容器字号，长句只在尺寸或内容变化时测量。
  box.style.removeProperty('font-size');
  const fits = () =>
    box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1;
  if (fits()) return;
  let low = 11,
    high = Math.floor(parseFloat(getComputedStyle(box).fontSize));
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    box.style.fontSize = mid + 'px';
    if (fits()) low = mid;
    else high = mid - 1;
  }
  box.style.fontSize = low + 'px';
}
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(fit);
    if (lines.value) observer.observe(lines.value);
  }
  fit();
});
watch([verse, vertical, wide], fit, { flush: 'post' });
// 手动刷新至少转一圈，避免请求过快时点击没有任何可见反馈。
const MIN_SPIN_MS = 600;
const refreshToastKey = `widget-refresh:${useId()}`;
const manualSpin = ref(false);
let spinTimer: ReturnType<typeof setTimeout> | undefined;
const spinning = computed(() => manualSpin.value || !!state.value?.loading);
function onRefreshClick() {
  if (props.preview) return;
  manualSpin.value = true;
  clearTimeout(spinTimer);
  spinTimer = setTimeout(() => (manualSpin.value = false), MIN_SPIN_MS);
  dismissToastKey(refreshToastKey);
  void refresh(true)?.then(() => {
    if (state.value?.failed)
      showToast(`${props.t('widget.poetry')} · ${props.t('widget.poetry.offline')}`, {
        kind: 'error',
        key: refreshToastKey,
      });
  });
}
// 等到抬手才判断长按，移动仍交给桌面拖放。手机不依赖鼠标悬停。
const toolsOpen = ref(false);
let touch: PointerEvent | undefined;
// 手指松开时浏览器可能把合成点击重新投递给刚出现的操作按钮。
let ignoreRelease = false;
function guardClick(event: MouseEvent) {
  if (!ignoreRelease || !event.detail) return;
  ignoreRelease = false;
  event.stopPropagation();
  event.preventDefault();
}
let hideTools: ReturnType<typeof setTimeout> | undefined;
function touchStart(event: PointerEvent) {
  if (event.pointerType !== 'touch' || props.preview) return;
  toolsOpen.value = false;
  touch = event.isPrimary ? event : undefined;
}
function touchMove(event: PointerEvent) {
  if (touch && Math.hypot(event.clientX - touch.clientX, event.clientY - touch.clientY) > 10)
    touch = undefined;
}
function touchEnd(event: PointerEvent) {
  touchMove(event);
  if (touch?.pointerId === event.pointerId && event.timeStamp - touch.timeStamp >= 500) {
    ignoreRelease = true;
    toolsOpen.value = true;
    clearTimeout(hideTools);
    hideTools = setTimeout(() => (toolsOpen.value = false), 5000);
  }
  touch = undefined;
}
onBeforeUnmount(() => {
  observer?.disconnect();
  clearTimeout(hideTools);
  clearTimeout(spinTimer);
  dismissToastKey(refreshToastKey);
});
</script>

<template>
  <div
    class="poetry"
    :class="{ wide, vertical }"
    @pointerdown.capture="ignoreRelease = false"
    @pointerdown="touchStart"
    @pointermove="touchMove"
    @pointerup="touchEnd"
    @pointercancel="touch = undefined"
    @click.capture="guardClick"
    :title="poem.content + ' ' + credit + '《' + poem.origin.title + '》'"
  >
    <InkLandscape v-if="wide" class="ink" :tags="poem.matchTags" :verse="poem.content" />
    <div class="sheet">
      <div ref="lines" class="verse">
        <span :key="poem.id">{{ verse }}</span>
      </div>
      <footer :key="poem.id">
        <span class="by">{{ credit }}</span>
        <span class="title">《{{ poem.origin.title }}》</span>
      </footer>
    </div>
    <span class="seal" aria-hidden="true"><AppIcon name="poetry" size="100%" /></span>
    <div
      v-if="!preview"
      class="actions"
      :class="{ held: toolsOpen }"
      data-no-drag
      @pointerdown.stop
      @click.stop="toolsOpen = false"
      @keydown.stop
    >
      <button
        type="button"
        class="refresh"
        :disabled="!state || state.loading || state.storageError"
        :aria-label="t('widget.poetry.next')"
        :title="t('widget.poetry.next')"
        :aria-busy="state?.loading ? 'true' : undefined"
        @click="onRefreshClick"
      >
        <UiIcon
          name="refresh"
          :size="14"
          class="shrink-0"
          :class="spinning ? 'animate-spin' : ''"
        />
      </button>
      <button
        v-if="toolsOpen"
        type="button"
        :aria-label="t('widget.poetry.copy')"
        :title="t('widget.poetry.copy')"
        @click="copyPoem(poem, t)"
      >
        <UiIcon name="copy" :size="16" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.poetry {
  position: relative;
  width: 100%;
  height: 100%;
  container-type: size;
  isolation: isolate;
  color: light-dark(#243836, #edf6ef);
  background: linear-gradient(
    120deg,
    light-dark(#fffbefdb, #172a2cdb),
    light-dark(#e2eee89c, #304744a6)
  );
  cursor: pointer;
}
.ink {
  position: absolute;
  inset: 0 0 0 auto;
  height: 100%;
  width: 86%;
  z-index: -1;
}
.sheet {
  position: absolute;
  inset: 12cqh 8cqw 11cqh;
  display: flex;
  flex-direction: column;
  gap: 5cqh;
  align-items: center;
  justify-content: center;
}
.wide .sheet {
  inset-inline: 7cqw 33cqw;
  align-items: stretch;
}
.vertical .sheet {
  flex-direction: row-reverse;
  gap: 7cqw;
  inset: 8cqh 16cqw 8cqh 12cqw;
}
.verse {
  display: grid;
  place-items: center;
  min-height: 0;
  min-width: 0;
  width: 100%;
  flex: 1;
  white-space: pre-line;
  overflow: hidden;
  overflow-wrap: anywhere;
  font: 500 clamp(16px, min(12.3cqw, 14cqh), 24px)/1.72 var(--font-reading);
  letter-spacing: 0.045em;
}
.verse span {
  animation: ink-in 280ms ease-out;
}
.wide .verse {
  place-items: center start;
  font-size: clamp(17px, 14cqh, 24px);
}
.vertical .verse {
  height: 100%;
  width: auto;
  writing-mode: vertical-rl;
  text-orientation: upright;
  letter-spacing: 0.065em;
}
footer {
  color: light-dark(#495e57, #ceddd7);
  font-size: clamp(11px, 7.4cqh, var(--text-control-size));
  line-height: 1.55;
  text-align: center;
  max-width: 80%;
}
.by,
.title {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.wide footer {
  display: flex;
  max-width: 100%;
  gap: 0.3em;
}
.wide .by {
  flex: none;
}
.vertical footer {
  writing-mode: vertical-rl;
  max-height: 80%;
  text-align: start;
  letter-spacing: 0.08em;
}
.vertical .by,
.vertical .title {
  max-height: 100%;
}
.seal {
  position: absolute;
  right: 7%;
  bottom: 8%;
  width: clamp(18px, 12cqh, 26px);
  aspect-ratio: 1;
  pointer-events: none;
}
.wide .seal {
  right: 5%;
}
.actions {
  position: absolute;
  right: 6px;
  top: 6px;
  display: flex;
  gap: 2px;
  color: var(--text-secondary);
}
.actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  transition:
    opacity 120ms ease,
    color 150ms ease;
}
.actions button:is(:hover, :focus-visible):not(:disabled) {
  color: var(--text);
}
.actions button:active:not(:disabled) {
  opacity: 0.8;
}
.actions button:disabled {
  cursor: default;
  opacity: 1;
}
@media (hover: hover) and (pointer: fine) {
  .poetry:not(:hover, :focus-within) .actions:not(.held) .refresh:not(:disabled) {
    opacity: 0;
    pointer-events: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .actions button {
    transition: none;
  }
}
.actions.held {
  top: 50%;
  right: 50%;
  translate: 50% -50%;
  gap: 4px;
  padding: 3px;
  background: var(--meowv-os-raised);
  color: var(--text);
  border-radius: var(--radius-pill);
  box-shadow: var(--tile-shadow);
}
.actions.held button {
  width: 40px;
  height: 40px;
}
.actions.held button:is(:hover, :focus-visible) {
  background: var(--meowv-os-selected);
}
@keyframes ink-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .poetry {
    background: var(--surface);
    color: var(--text);
  }
  .ink {
    display: none;
  }
  footer {
    color: inherit;
  }
}
</style>
