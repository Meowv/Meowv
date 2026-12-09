<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { appearanceOptions, type ControlDefinition } from './registry';
import type { ControlRuntime } from './runtime';

defineProps<{ definition: ControlDefinition; runtime: ControlRuntime; preview?: boolean }>();
</script>

<template>
  <div class="control-appearance-options" role="group" :aria-label="runtime.t(definition.title)">
    <button
      v-for="{ id, icon, label } in appearanceOptions"
      :key="id"
      type="button"
      :aria-pressed="runtime.context.preferences.appearance === id"
      :disabled="preview || runtime.busy(definition)"
      @click="runtime.execute(definition, ({ preferences }) => preferences.setAppearance(id))"
    >
      <UiIcon :name="icon" :size="16" />{{ runtime.t(label) }}
    </button>
  </div>
</template>
