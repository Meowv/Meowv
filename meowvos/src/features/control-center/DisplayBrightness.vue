<script setup lang="ts">
import { onBeforeUnmount } from 'vue';
import { MIN_PAGE_BRIGHTNESS } from '@/domain/controlCenter';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { useControlCenterStore } from './store';

const props = defineProps<{ t: Translate; preview?: boolean }>();
const controls = useControlCenterStore();

function update(event: Event) {
  if (props.preview || !(event.target instanceof HTMLInputElement)) return;
  controls.setBrightness(event.target.valueAsNumber, event.type === 'input');
}

onBeforeUnmount(() => {
  if (!props.preview) controls.clearBrightnessPreview();
});
</script>

<template>
  <label class="display-brightness" :title="t('controlCenter.brightness')">
    <span
      >{{ t('controlCenter.display')
      }}<span class="range-value" aria-hidden="true">{{ controls.brightness }}%</span></span
    >
    <span class="display-brightness-track">
      <UiIcon name="sun" :size="15" />
      <input
        type="range"
        :min="MIN_PAGE_BRIGHTNESS"
        max="100"
        step="1"
        :disabled="preview"
        :value="controls.brightness"
        :aria-label="t('controlCenter.brightness')"
        :aria-valuetext="controls.brightness + '%'"
        :style="{
          '--range-progress':
            ((controls.brightness - MIN_PAGE_BRIGHTNESS) / (100 - MIN_PAGE_BRIGHTNESS)) * 100 + '%',
        }"
        @input="update"
        @change="update"
        @pointercancel="controls.clearBrightnessPreview()"
        @keydown.esc="controls.clearBrightnessPreview()"
      />
      <UiIcon name="sun" :size="20" />
    </span>
  </label>
</template>

<style scoped>
.range-value {
  float: right;
  font-variant-numeric: tabular-nums;
  visibility: hidden;
}
label:has(input:is(:active, :focus-visible, :hover)) .range-value {
  visibility: visible;
}
.display-brightness {
  display: grid;
  align-content: center;
  gap: 0;
  padding: 0 14px;
  min-width: 0;
  font-size: var(--text-control-size);
  font-weight: 600;
  line-height: 1.2;
}
.display-brightness-track {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
input {
  flex: 1;
  appearance: none;
  min-width: 0;
  width: 100%;
  height: 28px;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
  color: var(--text);
  touch-action: pan-y;
  --track: linear-gradient(
    to right,
    currentColor var(--range-progress),
    var(--meowv-os-control) var(--range-progress)
  );
}
input:focus-visible {
  background: var(--meowv-os-focus);
}
input::-webkit-slider-runnable-track {
  height: 5px;
  border-radius: 999px;
  background: var(--track);
}
input::-moz-range-track {
  height: 5px;
  border-radius: 999px;
  background: var(--track);
}
input::-webkit-slider-thumb {
  appearance: none;
  width: 12px;
  height: 12px;
  margin-top: -3.5px;
  border-radius: 50%;
  background: var(--liquid-thumb);
  opacity: 0.8;
}
input::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border: none;
  border-radius: 50%;
  background: var(--liquid-thumb);
  opacity: 0.8;
}
input:is(:hover, :active, :focus-visible)::-webkit-slider-thumb {
  opacity: 1;
}
input:is(:hover, :active, :focus-visible)::-moz-range-thumb {
  opacity: 1;
}
@media (pointer: coarse) {
  input {
    height: 40px;
    margin-block: -6px;
  }
}
@media (forced-colors: active) {
  input {
    appearance: auto;
  }
}
</style>
