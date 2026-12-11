<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import { mediaTime } from '../format';
const props = defineProps<{
  positionMs: number;
  durationMs: number | null;
  seekable: boolean;
  readOnly?: boolean;
  itemId: string | null;
  t: Translate;
}>();
const emit = defineEmits<{ seek: [ms: number] }>();
const draft = ref<number | null>(null);
let interactionItem: string | null = null;
let interacting = false;
const valid = computed(
  () =>
    !props.readOnly &&
    props.seekable &&
    !!props.itemId &&
    Number.isFinite(props.durationMs) &&
    (props.durationMs ?? 0) > 0,
);
const maximum = computed(() =>
  Number.isFinite(props.durationMs) && (props.durationMs ?? 0) > 0 ? props.durationMs! : 0,
);
const value = computed(() =>
  Math.max(
    0,
    Math.min(
      Number.isFinite(draft.value ?? props.positionMs) ? (draft.value ?? props.positionMs) : 0,
      maximum.value,
    ),
  ),
);
const percent = computed(() => (maximum.value ? (value.value / maximum.value) * 100 : 0) + '%');
const valueText = computed(() =>
  maximum.value
    ? props.t('media.progressTime', {
        current: mediaTime(value.value, '0:00'),
        total: mediaTime(maximum.value, '0:00'),
      })
    : undefined,
);
watch(
  () => [props.itemId, props.readOnly],
  () => {
    draft.value = null;
  },
);
function begin() {
  interactionItem = props.itemId;
  interacting = true;
}
function keydown(event: KeyboardEvent) {
  if (
    [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
      'PageUp',
      'PageDown',
    ].includes(event.key)
  )
    begin();
}
function input(event: Event) {
  if (!valid.value) return;
  if (!interacting) begin();
  const range = event.target as HTMLInputElement;
  if (interactionItem !== props.itemId) {
    range.value = String(value.value);
    return;
  }
  draft.value = Number(range.value);
}
function commit(event: Event) {
  const ms = Number((event.target as HTMLInputElement).value);
  if (interacting && interactionItem === props.itemId && valid.value && Number.isFinite(ms))
    emit('seek', Math.min(maximum.value, Math.max(0, ms)));
  cancel();
}
function cancel() {
  draft.value = null;
  interacting = false;
  interactionItem = null;
}
</script>
<template>
  <div
    v-if="!readOnly || (itemId && maximum)"
    class="media-progress"
    :class="{ 'is-read-only': readOnly }"
  >
    <span :aria-hidden="readOnly || undefined">{{
      itemId && maximum ? mediaTime(value) : ''
    }}</span>
    <div
      v-if="readOnly"
      class="media-progress-track"
      role="progressbar"
      :aria-label="t('media.seek')"
      :aria-valuemin="0"
      :aria-valuemax="maximum"
      :aria-valuenow="value"
      :aria-valuetext="valueText"
    >
      <span :style="{ width: percent }"></span>
    </div>
    <input
      v-else
      type="range"
      min="0"
      :max="maximum || 1"
      step="1000"
      :value="value"
      :style="{ '--media-progress-percent': percent }"
      data-no-drag
      :disabled="!valid"
      :aria-label="t('media.seek')"
      :aria-valuetext="valueText"
      @click.stop
      @pointerdown.stop="begin"
      @keydown.stop="keydown"
      @input="input"
      @change="commit"
      @pointercancel="cancel"
      @blur="cancel"
    />
    <span :aria-hidden="readOnly || undefined">{{
      itemId && maximum ? mediaTime(maximum) : ''
    }}</span>
  </div>
</template>
<style scoped>
.media-progress {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-width: 0;
  min-height: 16px;
  color: var(--media-secondary, var(--text-muted));
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.media-progress span {
  flex: none;
}
.media-progress.is-read-only {
  min-height: 0;
  color: var(--media-caption, var(--text-muted));
}
.media-progress-track {
  flex: 1;
  min-width: 0;
  height: 3px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--media-progress-track, var(--meowv-os-divider));
}
.media-progress-track > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--media-progress-fill, var(--meowv-os-accent));
}
.media-progress input {
  flex: 1;
  width: 0;
  min-width: 0;
  height: 16px;
  margin: 0;
  appearance: none;
  background: transparent;
  touch-action: none;
  cursor: pointer;
}
.media-progress input::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--media-progress-fill, var(--meowv-os-accent)) var(--media-progress-percent),
    var(--media-progress-track, var(--meowv-os-divider)) var(--media-progress-percent)
  );
}
.media-progress input::-webkit-slider-thumb {
  appearance: none;
  width: 11px;
  height: 11px;
  margin-top: -3.5px;
  border-radius: 50%;
  background: var(--media-progress-fill, var(--meowv-os-accent));
}
.media-progress input::-moz-range-track {
  height: 4px;
  border-radius: 999px;
  background: var(--media-progress-track, var(--meowv-os-divider));
}
.media-progress input::-moz-range-progress {
  height: 4px;
  border-radius: 999px;
  background: var(--media-progress-fill, var(--meowv-os-accent));
}
.media-progress input::-moz-range-thumb {
  width: 11px;
  height: 11px;
  border: 0;
  border-radius: 50%;
  background: var(--media-progress-fill, var(--meowv-os-accent));
}
.media-progress input:disabled {
  cursor: default;
  opacity: 0.45;
}
.media-progress input:focus-visible {
  background: var(--meowv-os-hover);
}
</style>
