<script setup lang="ts">
import { onMounted } from 'vue';
import type { Translate } from '@/i18n';
import TimeZonePicker from '@/shared/ui/TimeZonePicker.vue';

defineProps<{
  draft: Record<string, unknown>;
  t: Translate;
  language: string;
  timeZone?: string;
}>();
const emit = defineEmits<{
  'update-field': [key: string, value: string];
  'save-status': [status: { canSave: boolean; validating: boolean }];
}>();
onMounted(() => emit('save-status', { canSave: true, validating: false }));
</script>

<template>
  <TimeZonePicker
    inline
    field-id="clock-zone"
    :t="t"
    :model-value="typeof draft.timezone === 'string' ? draft.timezone : ''"
    :local-label="t('clockApp.follow')"
    @update:model-value="emit('update-field', 'timezone', $event)"
  />
</template>
