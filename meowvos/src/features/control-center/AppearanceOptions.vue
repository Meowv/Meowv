<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { appearanceOptions, type ControlDefinition } from './registry';
import type { ControlRuntime } from './runtime';

defineProps<{ definition: ControlDefinition; runtime: ControlRuntime; preview?: boolean }>();

function navigate(event: KeyboardEvent) {
  const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!delta || !(event.currentTarget instanceof HTMLElement)) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')];
  const index = buttons.findIndex((button) => button === event.target);
  if (index < 0) return;
  event.preventDefault();
  event.stopPropagation();
  if (buttons[index]?.getAttribute('aria-disabled') === 'true') return;
  const next = buttons[(index + delta + buttons.length) % buttons.length]!;
  next.focus();
  next.click();
}
</script>

<template>
  <div
    class="control-appearance-options"
    role="radiogroup"
    @keydown="navigate"
    :aria-label="runtime.t(definition.title)"
  >
    <button
      v-for="{ id, icon, label } in appearanceOptions"
      :key="id"
      type="button"
      role="radio"
      :tabindex="runtime.context.preferences.appearance === id ? 0 : -1"
      :aria-checked="runtime.context.preferences.appearance === id"
      :disabled="preview"
      :aria-disabled="runtime.busy(definition)"
      @click="runtime.execute(definition, ({ preferences }) => preferences.setAppearance(id))"
    >
      <UiIcon :name="icon" :size="16" />{{ runtime.t(label) }}
    </button>
  </div>
</template>
