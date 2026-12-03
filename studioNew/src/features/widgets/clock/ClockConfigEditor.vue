<script setup lang="ts">
import type { WidgetConfigEditorProps } from '../contract';
import TimeZonePicker from './TimeZonePicker.vue';

defineProps<WidgetConfigEditorProps>();
const emit = defineEmits<{ 'update-field': [key: string, value: string] }>();
</script>

<template>
  <div>
    <label class="studio-section-label ml-1" for="field-timezone">{{
      t('widget.clock.timezone')
    }}</label>
    <TimeZonePicker
      field-id="field-timezone"
      :model-value="String(draft.timezone ?? '')"
      :language="language"
      :t="t"
      @update:model-value="emit('update-field', 'timezone', $event)"
    />
  </div>
</template>
