<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import type { WorldClockReading } from '../types';
import WorldClockCard from './WorldClockCard.vue';

/**
 * 城市列表与拖动排序。
 *
 * 拖动用指针事件 + 克隆卡片实现：原卡片留位并暂时透明，
 * 其余卡片按「让位位移」平移，松手后才真正改顺序，
 * 这样重排只需要一次状态写入，滚动与动画也不会互相打断。
 */
const props = defineProps<{
  readings: readonly WorldClockReading[];
  selectedId?: string;
  t: Translate;
}>();

const emit = defineEmits<{
  select: [id: string];
  menu: [id: string, event: MouseEvent | KeyboardEvent];
  move: [id: string, index: number];
  shift: [id: string, offset: number];
  add: [];
}>();

const host = ref<HTMLElement>();
const layer = ref<HTMLElement>();
const dragged = ref<string>();
const dropIndex = ref<number>();
const draggedHeight = ref(0);

interface Gesture {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  card: HTMLElement;
  scroller: HTMLElement;
  rows: HTMLElement[];
  offsetX: number;
  offsetY: number;
}

let gesture: Gesture | undefined;
let ghost: HTMLElement | undefined;
let frame = 0;

const dragPreview = computed(() => {
  const index = dropIndex.value;
  if (index == null || !dragged.value) return undefined;
  const from = props.readings.findIndex(({ id }) => id === dragged.value);
  if (from < 0) return undefined;
  // `index` 是插入位（0…n），换算成「松手后所在的下标」用于让位预览。
  return { from, to: index - Number(from < index) };
});

function cardStyle(index: number): Record<string, string> | undefined {
  const range = dragPreview.value;
  if (!range) return undefined;
  const { from, to } = range;
  if (from < index && index <= to) return { '--clock-card-offset': `-${draggedHeight.value}px` };
  if (to <= index && index < from) return { '--clock-card-offset': `${draggedHeight.value}px` };
  return undefined;
}

function slotAt(current: Gesture, bounds: DOMRect): number | undefined {
  const { x, y, rows } = current;
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return undefined;
  // 只按未位移的列表槽位命中，避免让位动画影响判断。
  const index = rows.findIndex((row) => {
    const rect = row.getBoundingClientRect();
    return y < rect.top + rect.height / 2;
  });
  return index < 0 ? rows.length : index;
}

function positionGhost(current: Gesture): void {
  const container = layer.value;
  if (!ghost || !container) return;
  const bounds = container.getBoundingClientRect();
  const scaleX = bounds.width / container.clientWidth || 1;
  const scaleY = bounds.height / container.clientHeight || 1;
  const x = (current.x - current.offsetX - bounds.left) / scaleX;
  const y = (current.y - current.offsetY - bounds.top) / scaleY;
  ghost.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function preview(): void {
  frame = 0;
  if (!gesture || !dragged.value) return;
  const { scroller, x, y } = gesture;
  const bounds = scroller.getBoundingClientRect();
  if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) {
    const velocity = y < bounds.top + 24 ? -8 : y > bounds.bottom - 24 ? 8 : 0;
    const position = scroller.scrollTop;
    if (velocity) scroller.scrollTop += velocity;
    if (scroller.scrollTop !== position) frame = requestAnimationFrame(preview);
  }
  dropIndex.value = slotAt(gesture, bounds);
  positionGhost(gesture);
}

// 指针捕获会在拖动结束后向原卡片派发 click，排序不应切换当前表盘。
let suppressClick = false;
function selectCity(id: string, event: MouseEvent): void {
  if (!suppressClick || event.detail === 0) emit('select', id);
}
function beginDrag(event: PointerEvent): void {
  suppressClick = false;
  if (!event.isPrimary || event.button !== 0 || event.pointerType === 'touch' || gesture) return;
  const target = event.target instanceof Element ? event.target : null;
  const card = target?.closest<HTMLElement>('[data-clock-city]');
  const scroller = host.value;
  if (!card || !scroller || !card.dataset.clockCity) return;
  const rect = card.getBoundingClientRect();
  gesture = {
    id: card.dataset.clockCity,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    card,
    scroller,
    rows: Array.from(scroller.querySelectorAll<HTMLElement>('[data-clock-city]')),
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
  };
  card.setPointerCapture(event.pointerId);
  scroller.addEventListener('pointermove', moveDrag);
  scroller.addEventListener('pointerup', commitDrag);
  scroller.addEventListener('pointercancel', cancelDrag);
  document.addEventListener('keydown', onKeydown, true);
}

function moveDrag(event: PointerEvent): void {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  gesture.x = event.clientX;
  gesture.y = event.clientY;
  if (!dragged.value) {
    if (Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) < 5) return;
    if (!layer.value) return;
    ghost = gesture.card.cloneNode(true) as HTMLElement;
    ghost.classList.add('world-clock-card-ghost');
    ghost.removeAttribute('tabindex');
    ghost.removeAttribute('aria-label');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = `${gesture.card.offsetWidth}px`;
    layer.value.append(ghost);
    const rowGap = parseFloat(getComputedStyle(gesture.card.parentElement ?? gesture.card).rowGap);
    draggedHeight.value = gesture.card.offsetHeight + (rowGap || 0);
    suppressClick = true;
    dragged.value = gesture.id;
    positionGhost(gesture);
  }
  if (!frame) frame = requestAnimationFrame(preview);
}

function commitDrag(event: PointerEvent): void {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const id = dragged.value;
  const index =
    id == null
      ? undefined
      : slotAt(
          { ...gesture, x: event.clientX, y: event.clientY },
          gesture.scroller.getBoundingClientRect(),
        );
  const from = id ? props.readings.findIndex((reading) => reading.id === id) : -1;
  endDrag();
  if (id == null || index == null || from < 0) return;
  const to = Math.min(Math.max(index - Number(from < index), 0), props.readings.length - 1);
  if (to !== from) emit('move', id, to);
}

function cancelDrag(event: PointerEvent): void {
  if (event.pointerId === gesture?.pointerId) endDrag();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !gesture) return;
  event.preventDefault();
  event.stopPropagation();
  endDrag();
}

function endDrag(): void {
  const current = gesture;
  gesture = undefined;
  dragged.value = undefined;
  dropIndex.value = undefined;
  ghost?.remove();
  ghost = undefined;
  cancelAnimationFrame(frame);
  frame = 0;
  document.removeEventListener('keydown', onKeydown, true);
  if (!current) return;
  const { scroller, card, pointerId } = current;
  scroller.removeEventListener('pointermove', moveDrag);
  scroller.removeEventListener('pointerup', commitDrag);
  scroller.removeEventListener('pointercancel', cancelDrag);
  if (card.hasPointerCapture(pointerId)) card.releasePointerCapture(pointerId);
}

onBeforeUnmount(endDrag);
</script>

<template>
  <div class="world-clock-list-area">
    <div ref="host" class="world-clock-list-host meowv-os-scrollbar">
      <TransitionGroup
        v-if="readings.length"
        tag="ul"
        name="world-clock"
        class="world-clock-list"
        :data-sorting="dragged ? '' : undefined"
      >
        <WorldClockCard
          v-for="(reading, index) in readings"
          :key="reading.id"
          :reading="reading"
          :selected="selectedId === reading.id"
          @select="selectCity"
          :t="t"
          :style="cardStyle(index)"
          :data-dragging="dragged === reading.id ? '' : undefined"
          @menu="(id, event) => emit('menu', id, event)"
          @shift="(id, offset) => emit('shift', id, offset)"
          @pointerdown="beginDrag"
        />
      </TransitionGroup>
      <div v-else class="world-clock-empty">
        <UiIcon name="clock" :size="26" aria-hidden="true" />
        <p class="world-clock-empty-title">{{ t('clockApp.emptyTitle') }}</p>
        <p class="world-clock-empty-hint">{{ t('clockApp.emptyHint') }}</p>
        <button
          type="button"
          class="meowv-os-secondary-button world-clock-empty-add"
          @click="emit('add')"
        >
          <UiIcon name="add" :size="15" aria-hidden="true" />
          {{ t('clockApp.addCity') }}
        </button>
      </div>
    </div>
    <div ref="layer" class="world-clock-drag-layer" aria-hidden="true" />
  </div>
</template>

<style scoped>
.world-clock-list-area {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.world-clock-list-host {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
  padding-block-end: 4px;
}

.world-clock-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.world-clock-list[data-sorting] {
  user-select: none;
}

.world-clock-list[data-sorting] .world-clock-card {
  cursor: grabbing;
  transform: translateY(var(--clock-card-offset, 0px));
  transition: transform 200ms var(--ease-out);
}

.world-clock-list [data-dragging] {
  opacity: 0;
}

@media (pointer: fine) {
  .world-clock-list .world-clock-card {
    cursor: pointer;
    user-select: none;
  }
}

.world-clock-drag-layer {
  position: absolute;
  z-index: 2;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.world-clock-drag-layer :deep(.world-clock-card-ghost) {
  position: absolute;
  inset: 0 auto auto 0;
  box-shadow: 0 8px 22px light-dark(rgb(34 52 75 / 22%), rgb(0 0 0 / 38%));
  will-change: transform;
}

.world-clock-enter-active {
  transition:
    opacity 200ms var(--ease-out),
    transform 200ms var(--ease-out);
}

.world-clock-leave-active {
  position: absolute;
  width: 100%;
  transition:
    opacity 180ms var(--ease-out),
    transform 180ms var(--ease-out);
}

.world-clock-enter-from {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
}

.world-clock-leave-to {
  opacity: 0;
  transform: translateX(12px) scale(0.98);
}

.world-clock-move {
  transition: transform 200ms var(--ease-out);
}

.world-clock-empty {
  display: flex;
  height: 100%;
  min-height: 160px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 24px 16px;
  color: var(--text-muted);
  text-align: center;
}

.world-clock-empty-title {
  margin: 4px 0 0;
  color: var(--text-secondary);
  font-size: var(--text-control-size);
  font-weight: 600;
}

.world-clock-empty-hint {
  margin: 0;
  font-size: var(--text-caption-size);
}

.world-clock-empty-add {
  min-height: 32px;
  margin-top: 10px;
  padding: 0 12px;
  font-size: var(--text-caption-size);
}

@media (prefers-reduced-motion: reduce) {
  .world-clock-list[data-sorting] .world-clock-card,
  .world-clock-enter-active,
  .world-clock-leave-active,
  .world-clock-move {
    transition: none;
  }
}
</style>
