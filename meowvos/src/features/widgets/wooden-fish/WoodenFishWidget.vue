<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { UiIcon } from '@/shared/icons';
import { showToast } from '@/shared/composables/useToast';
import type { WidgetCardProps } from '../contract';
import { fishConfig } from './definition';
import { useWoodenFishCounter } from './useWoodenFishCounter';
import { useWoodenFishAudio } from './woodenFishAudio';
import WoodenFishArt from './WoodenFishArt.vue';

const props = defineProps<WidgetCardProps>();
const config = computed(() => fishConfig(props.item.widgetConfig));
const counter = props.preview ? undefined : useWoodenFishCounter(props);
const audio = counter
  ? useWoodenFishAudio(
      computed(() => config.value.tone),
      counter.muted,
      () =>
        showToast(props.t('widget.woodenFish.audioError'), { kind: 'warning', key: 'fish-sound' }),
    )
  : undefined;
const all = ref(false);
const period = (total: boolean) =>
  props.t(total ? 'widget.woodenFish.total' : 'widget.woodenFish.today');
const value = computed(() =>
  counter ? (all.value ? counter.total.value : counter.today.value) : 36,
);
const display = computed(() =>
  value.value.toLocaleString(props.language, {
    notation: value.value >= 10000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }),
);
const countLabel = computed(() =>
  props.t('widget.woodenFish.switch', {
    period: period(all.value),
    count: value.value.toLocaleString(props.language),
    next: period(!all.value),
  }),
);
const soundLabel = computed(
  () =>
    props.t('widget.woodenFish.sound') +
    (audio?.systemMuted() ? ' · ' + props.t('widget.woodenFish.muted') : ''),
);
const art = ref<InstanceType<typeof WoodenFishArt>>();
const labels = ref<number[]>([]);
const timers = new Map<number, ReturnType<typeof setTimeout>>();
let index = 0;
function remove(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  labels.value = labels.value.filter((n) => n !== id);
}
function strike() {
  if (!counter || props.preview) return;
  counter.strike();
  audio?.play();
  art.value?.strike();
  if (config.value.feedback === 'off') return;
  if (labels.value.length === 3) remove(labels.value[0]!);
  const id = ++index;
  labels.value.push(id);
  timers.set(
    id,
    setTimeout(() => remove(id), 550),
  );
}
onBeforeUnmount(() => timers.forEach((timer) => clearTimeout(timer)));

// 只由 click 提交。指针取消、长按或移出热区后产生的合成 click 一律忽略。
let press: PointerEvent | undefined;
let cancelled = false;
const pressed = ref(false);
function cancel() {
  cancelled = true;
  pressed.value = false;
}
function down(event: PointerEvent, pressEffect = false) {
  cancelled = !event.isPrimary || event.button !== 0;
  if (cancelled) return;
  press = event;
  pressed.value = pressEffect;
  (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
}
function move(event: PointerEvent) {
  if (press && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 8)
    cancel();
}
function up(event: PointerEvent) {
  move(event);
  if (!press || press.pointerId !== event.pointerId || event.timeStamp - press.timeStamp >= 500)
    cancelled = true;
  press = undefined;
  pressed.value = false;
}
function key(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.stopPropagation();
    if (event.repeat) event.preventDefault();
  }
}
function click(event: MouseEvent, action: 'strike' | 'mute' | 'count') {
  if (
    !counter ||
    props.preview ||
    event.button !== 0 ||
    (event.detail && cancelled) ||
    (event.currentTarget as Element).closest('[inert]')
  )
    return;
  if (action === 'strike') strike();
  else if (action === 'mute') counter.toggle();
  else all.value = !all.value;
}
</script>

<template>
  <div
    class="fish-card"
    data-wooden-fish
    data-ignore-space-lock
    @click.stop
    @dblclick.stop
    @keydown="key"
    @keyup.space.stop
    @contextmenu="cancel()"
    @pointercancel="
      cancel();
      press = undefined;
    "
    @pointermove="move"
    @pointerup="up"
  >
    <button
      type="button"
      class="count"
      :disabled="preview"
      :title="countLabel"
      :aria-label="countLabel"
      @pointerdown.stop="down"
      @click="click($event, 'count')"
    >
      <span>{{ period(all) }}</span><strong>{{ display }}</strong>
    </button>
    <button
      type="button"
      class="sound"
      :disabled="preview"
      :title="soundLabel"
      :aria-label="soundLabel"
      :aria-pressed="!counter?.muted.value"
      @pointerdown.stop="down"
      @click="click($event, 'mute')"
    >
      <UiIcon
        :name="counter?.muted.value || audio?.systemMuted() ? 'volume-off' : 'volume'"
        :size="17"
      />
    </button>
    <button
      type="button"
      class="strike"
      :class="{ pressed }"
      :disabled="preview"
      :aria-label="t('widget.woodenFish.strike')"
      @pointerdown.stop="down($event, true)"
      @click="click($event, 'strike')"
    >
      <WoodenFishArt ref="art" />
    </button>
    <span v-for="id in labels" :key="id" class="merit" aria-hidden="true">{{
      t('widget.woodenFish.' + config.feedback)
    }}</span>
  </div>
</template>

<style scoped>
.fish-card {
  container-type: size;
  position: relative;
  width: 100%;
  height: 100%;
  isolation: isolate;
  color: var(--text);
  background: radial-gradient(
    ellipse 90% 82% at 46% 52%,
    light-dark(#ffe5b992, #8c492444),
    transparent
  );
}
button {
  display: flex;
  align-items: center;
  justify-content: center;
  position: absolute;
  cursor: pointer;
  touch-action: manipulation;
  border-radius: var(--radius-pill);
  user-select: none;
}
button:focus-visible {
  box-shadow: inset 0 0 0 2px var(--accent);
}
.count,
.sound {
  top: 3cqh;
  height: max(32px, 19cqh);
  z-index: 1;
}
.count {
  left: 4cqw;
  gap: 5px;
  padding: 0 4cqw;
  max-width: 65%;
  white-space: nowrap;
  font-size: clamp(11px, 6.6cqw, var(--text-control-size));
  color: var(--text-secondary);
}
.count strong {
  font-weight: 600;
  color: var(--text);
  font-family: var(--font-numeric);
  font-size: clamp(13px, 8.5cqw, 18px);
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sound {
  right: 3cqw;
  aspect-ratio: 1;
  color: var(--text-secondary);
}
.sound[aria-pressed='false'] {
  color: var(--text-muted);
}
.count:enabled:hover,
.sound:enabled:hover {
  background: var(--meowv-os-hover);
}
.strike {
  inset: 20% 9% 4%;
  border-radius: 40%;
}
.merit {
  position: absolute;
  top: 26%;
  left: 35%;
  translate: -50% 0;
  pointer-events: none;
  white-space: nowrap;
  font-size: var(--text-control-size);
  font-weight: 600;
  color: light-dark(#8d471c, #ffd195);
  animation: rise 550ms ease-out both;
}
@keyframes rise {
  0% {
    opacity: 0;
  }
  12% {
    opacity: 1;
  }
  60% {
    opacity: 1;
  }
  100% {
    transform: translateY(-20px);
    opacity: 0;
  }
}
@media (pointer: coarse) {
  .count,
  .sound {
    min-height: 44px;
    top: 0;
  }
  .sound {
    min-width: 44px;
    right: 1%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .merit {
    animation: none;
  }
  .merit ~ .merit {
    display: none;
  }
}
</style>
