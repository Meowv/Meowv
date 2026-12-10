<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import type { NoteColor } from '@/domain/note';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import PickerPopover from '@/shared/ui/PickerPopover.vue';
import { paperStyle } from '../runtime/colors';

const props = defineProps<{ color: NoteColor; opacity: number; t: Translate }>();
const emit = defineEmits<{ change: [opacity: number] }>();
const OPACITY_MIN = 0.35;
const OPACITY_MAX = 1;
const percent = computed(() => Math.round(props.opacity * 100));
const style = computed(() => paperStyle(props.color, props.opacity));
const opacityAnchor = ref<HTMLButtonElement>();
const opacityOpen = ref(false);
const opacityId = useId();

function setOpacity(value: number) {
  const next = Math.min(OPACITY_MAX, Math.max(OPACITY_MIN, Math.round(value * 100) / 100));
  emit('change', next);
}
function opacityFromEvent(event: PointerEvent, slider: HTMLElement) {
  const rect = slider.getBoundingClientRect();
  const ratio = (event.clientX - rect.left) / rect.width;
  setOpacity(ratio);
}
function opacityDown(event: PointerEvent) {
  event.preventDefault();
  event.stopPropagation();
  const slider = event.currentTarget as HTMLElement;
  slider.setPointerCapture(event.pointerId);
  opacityFromEvent(event, slider);
}
function opacityMove(event: PointerEvent) {
  const slider = event.currentTarget as HTMLElement;
  if (!slider.hasPointerCapture(event.pointerId)) return;
  opacityFromEvent(event, slider);
}
function opacityKeydown(event: KeyboardEvent) {
  const step = event.shiftKey ? 0.1 : 0.05;
  let next = props.opacity;
  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next += step;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next -= step;
  else if (event.key === 'Home') next = OPACITY_MIN;
  else if (event.key === 'End') next = OPACITY_MAX;
  else return;
  event.preventDefault();
  setOpacity(next);
}
function toggleOpacity() {
  opacityOpen.value = !opacityOpen.value;
}
function closeOpacity(restore: boolean) {
  opacityOpen.value = false;
  if (restore) opacityAnchor.value?.focus({ preventScroll: true });
}
</script>

<template>
  <div class="note-opacity-control">
    <button
      ref="opacityAnchor"
      type="button"
      class="note-icon-button meowv-os-control-glow"
      :aria-label="t('notes.opacity')"
      :title="t('notes.opacity')"
      aria-haspopup="dialog"
      :aria-expanded="opacityOpen"
      :aria-controls="opacityOpen ? opacityId : undefined"
      data-no-drag
      @pointerdown.stop
      @click.stop="toggleOpacity"
    >
      <UiIcon name="adjustments" :size="16" />
    </button>
    <PickerPopover
      v-if="opacityAnchor && opacityOpen"
      :id="opacityId"
      :open="opacityOpen"
      :anchor="opacityAnchor"
      :label="t('notes.opacity')"
      width="168px"
      focus-panel
      @close="closeOpacity"
    >
      <div class="note-opacity-popover" :style="style">
        <div
          class="note-opacity-slider meowv-os-control-glow"
          role="slider"
          tabindex="0"
          data-note-opacity-slider
          data-picker-focus
          :aria-valuemin="OPACITY_MIN * 100"
          :aria-valuemax="OPACITY_MAX * 100"
          :aria-valuenow="percent"
          :aria-valuetext="`${percent}%`"
          @pointerdown="opacityDown"
          @pointermove="opacityMove"
          @pointerup="opacityMove"
          @pointercancel="opacityMove"
          @keydown="opacityKeydown"
        >
          <span class="note-opacity-track">
            <span class="note-opacity-fill" :style="{ width: `${percent}%` }" />
          </span>
          <span class="note-opacity-thumb" :style="{ left: `${percent}%` }" />
        </div>
        <span class="note-opacity-value">{{ percent }}%</span>
      </div>
    </PickerPopover>
  </div>
</template>

<style scoped>
.note-opacity-control {
  position: relative;
}
.note-opacity-popover {
  display: flex;
  min-width: 128px;
  align-items: center;
  gap: 8px;
}
.note-opacity-slider {
  position: relative;
  flex: 1;
  height: 18px;
  cursor: pointer;
  touch-action: none;
}
.note-opacity-track {
  position: absolute;
  top: 7px;
  right: 4px;
  left: 4px;
  height: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--note-foreground) 24%, transparent);
}
.note-opacity-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--note-foreground);
  opacity: 0.55;
}
.note-opacity-thumb {
  position: absolute;
  top: 4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--note-foreground);
  box-shadow:
    0 0 0 1.5px color-mix(in srgb, var(--note-background) 85%, transparent),
    0 1px 3px rgb(0 0 0 / 30%);
  pointer-events: none;
  transform: translateX(-50%);
}
.note-opacity-slider:focus-visible {
  border-radius: 8px;
  outline: 2px solid var(--note-accent);
  outline-offset: 2px;
}
.note-opacity-value {
  flex: none;
  min-width: 34px;
  color: var(--note-muted);
  font-size: 11px;
  font-weight: 650;
  text-align: right;
}
</style>
