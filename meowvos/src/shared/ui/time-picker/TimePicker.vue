<script setup lang="ts">
import type { Translate } from '@/i18n';
import PickerField from '../PickerField.vue';
import TimePickerPanel from './TimePickerPanel.vue';

defineProps<{
  label: string;
  name?: string;
  invalid?: boolean;
  describedBy?: string;
  required?: boolean;
  t: Translate;
}>();
const value = defineModel<string>({ required: true });
</script>

<template>
  <PickerField
    v-model="value"
    :label="label"
    :name="name"
    :invalid="invalid"
    :described-by="describedBy"
    :required="required"
    placeholder="HH:MM"
    icon="clock"
    v-slot="{ choose }"
  >
    <TimePickerPanel :value="value" :t="t" @select="choose" />
  </PickerField>
</template>
