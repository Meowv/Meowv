<script setup lang="ts">
import { onBeforeUnmount } from 'vue';
import type { ControlDefinition } from './registry';
import type { ControlRuntime } from './runtime';

const props = defineProps<{
  definition: ControlDefinition;
  slider: NonNullable<ControlDefinition['slider']>;
  runtime: ControlRuntime;
  preview?: boolean;
}>();

let draft: number | undefined;

function input(event: Event) {
  draft = (event.target as HTMLInputElement).valueAsNumber;
  props.runtime.context.preferences.previewDock({ [props.slider.key]: draft });
}

function clear(element?: HTMLInputElement) {
  if (draft === undefined) return;
  props.runtime.context.preferences.clearDockPreview(props.slider.key, draft);
  draft = undefined;
  if (element) element.value = String(props.runtime.context.preferences.dock[props.slider.key]);
}

async function change(event: Event) {
  const element = event.target as HTMLInputElement;
  const value = element.valueAsNumber;
  const key = props.slider.key;
  draft = undefined;
  const { preferences } = props.runtime.context;
  try {
    await props.runtime.execute(props.definition, () => preferences.setDock(key, value));
  } finally {
    preferences.clearDockPreview(key, value);
  }
}

onBeforeUnmount(() => clear());
</script>

<template>
  <label class="control-slider">
    <span>{{ runtime.t(definition.title) }}</span>
    <input
      type="range"
      :min="slider.min"
      :max="slider.max"
      :step="slider.step"
      :value="runtime.context.preferences.dock[slider.key]"
      :disabled="preview || runtime.busy(definition)"
      @input="input"
      @change="change"
      @pointercancel="clear($event.target as HTMLInputElement)"
      @blur="clear($event.target as HTMLInputElement)"
    />
  </label>
</template>
