<script setup lang="ts">
import { computed } from 'vue';
import { useMediaStore } from '@/features/media';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';

const props = defineProps<{ t: Translate; preview?: boolean }>();
const media = useMediaStore();
const percent = computed(() => Math.round((media.muted ? 0 : media.volume) * 100));

function update(event: Event) {
  if (props.preview || !(event.target instanceof HTMLInputElement)) return;
  media.setVolume(event.target.valueAsNumber / 100);
}
</script>

<template>
  <label class="sound-volume" :title="t('controlCenter.volume')">
    <span
      >{{ t('controlCenter.sound')
      }}<span class="range-value" aria-hidden="true">{{ percent }}%</span></span
    >
    <span class="sound-volume-track">
      <UiIcon name="volume" :size="15" />
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        :disabled="preview"
        :value="percent"
        :aria-label="t('controlCenter.volume')"
        :aria-valuetext="percent + '%'"
        :style="{ '--range-progress': percent + '%' }"
        @input="update"
        @change="update"
      />
      <UiIcon name="volume" :size="20" />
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
.sound-volume {
  display: grid;
  align-content: center;
  gap: 0;
  padding: 0 14px;
  min-width: 0;
  font-size: var(--text-control-size);
  font-weight: 600;
  line-height: 1.2;
}
.sound-volume-track {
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
