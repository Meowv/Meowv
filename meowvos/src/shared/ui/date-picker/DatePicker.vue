<script setup lang="ts">
import type { Translate } from '@/i18n';
import PickerField from '../PickerField.vue';
import DatePickerPanel from './DatePickerPanel.vue';

defineProps<{
  label: string;
  name?: string;
  invalid?: boolean;
  describedBy?: string;
  required?: boolean;
  today: string;
  language: string;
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
    placeholder="YYYY-MM-DD"
    icon="calendar"
    v-slot="{ choose }"
  >
    <DatePickerPanel
      :value="value"
      :today="today"
      :language="language"
      :t="t"
      @select="choose($event, true)"
    />
  </PickerField>
</template>
