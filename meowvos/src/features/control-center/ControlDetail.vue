<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import AppearanceOptions from './AppearanceOptions.vue';
import type { ControlDefinition } from './registry';
import type { ControlRuntime } from './runtime';

defineProps<{ definition: ControlDefinition; runtime: ControlRuntime; back?: boolean }>();
defineEmits<{ close: [] }>();
</script>

<template>
  <header class="control-detail-heading">
    <button
      v-if="back"
      type="button"
      class="control-detail-back"
      :aria-label="runtime.t('controlCenter.back')"
      @click="$emit('close')"
    >
      <UiIcon name="chevron-left" :size="17" />
    </button>
    <h2>{{ runtime.t(definition.title) }}</h2>
    <span v-if="definition.kind === 'status'">{{ runtime.state(definition).subtitle }}</span>
  </header>
  <AppearanceOptions
    v-if="definition.kind === 'selector'"
    :definition="definition"
    :runtime="runtime"
  />
  <dl v-else-if="definition.details" class="control-detail-rows">
    <div v-for="[label, value] in definition.details(runtime.context)" :key="label">
      <dt>{{ label }}</dt>
      <dd>{{ value }}</dd>
    </div>
  </dl>
</template>
