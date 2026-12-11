<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import { mediaTime } from '../format';
const props = defineProps<{
  positionMs: number;
  durationMs: number | null;
  seekable: boolean;
  itemId: string | null;
  t: Translate;
}>();
const emit = defineEmits<{ seek: [ms: number] }>();
const draft = ref<number | null>(null);
let interactionItem: string | null = null;
let interacting = false;
const valid = computed(
  () =>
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
watch(
  () => props.itemId,
  () => {
    draft.value = null;
  },
);
function begin() {
  interactionItem = props.itemId;
  interacting = true;
}
function input(event: Event) {
  if (!valid.value) return;
  if (!interacting) begin();
  draft.value = Number((event.target as HTMLInputElement).value);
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
  <div class="media-progress">
    <span>{{ itemId && maximum ? mediaTime(value) : '' }}</span>
    <input
      type="range"
      min="0"
      :max="maximum || 1"
      step="1000"
      :value="value"
      :disabled="!valid"
      :aria-label="t('media.seek')"
      :aria-valuetext="
        t('media.progressTime', {
          current: mediaTime(value, '0:00'),
          total: mediaTime(maximum, '0:00'),
        })
      "
      @click.stop
      @pointerdown="begin"
      @keydown="begin"
      @input="input"
      @change="commit"
      @pointercancel="cancel"
      @blur="cancel"
    />
    <span>{{ itemId && maximum ? mediaTime(maximum) : '' }}</span>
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
  color: var(--text-muted);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.media-progress span {
  flex: none;
}
.media-progress input {
  flex: 1;
  width: 0;
  min-width: 0;
  height: 16px;
  margin: 0;
  accent-color: var(--meowv-os-accent);
  cursor: pointer;
}
.media-progress input:disabled {
  cursor: default;
  opacity: 0.45;
}
.media-progress input:focus-visible {
  outline: 2px solid var(--meowv-os-focus);
  outline-offset: 2px;
}
</style>
