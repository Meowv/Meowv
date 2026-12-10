<script setup lang="ts">
import { computed, onMounted, ref, useId, watch, watchEffect } from 'vue';
import type { DesktopItem } from '@/domain/desktop';
import DatePicker from '@/shared/ui/date-picker/DatePicker.vue';
import TimePicker from '@/shared/ui/time-picker/TimePicker.vue';
import type { WidgetConfigEditorProps } from '../contract';
import { dateTimeInputIso, dateTimeInputValue } from '../runtime/dateTime';
import { limitCountdownName } from './countdownConfig';
import CountdownWidget from './CountdownWidget.vue';

const props = defineProps<WidgetConfigEditorProps>();
const emit = defineEmits<{
  'update-field': [key: string, value: unknown];
  'save-status': [status: { canSave: boolean; validating: boolean }];
}>();
const id = useId();
const nameInput = ref<HTMLInputElement>();
const eventName = computed(() => String(props.draft.eventName ?? ''));
const initialValue = dateTimeInputValue(props.draft.targetDate, props.timeZone);
const date = ref(initialValue.slice(0, 10));
const time = ref(initialValue.slice(11));
const valid = computed(() => !!dateTimeInputValue(props.draft.targetDate, props.timeZone));
const today = computed(() =>
  dateTimeInputValue(new Date().toISOString(), props.timeZone).slice(0, 10),
);
const previewItem = computed<DesktopItem>(() => ({
  id,
  title: '',
  type: 'widget',
  widgetType: 'countdown',
  widgetConfig: {
    widgetType: 'countdown',
    eventName: eventName.value,
    targetDate: String(props.draft.targetDate ?? ''),
  },
}));

watch(
  () => props.timeZone,
  (timeZone) => {
    const value = dateTimeInputValue(props.draft.targetDate, timeZone);
    if (!value) return;
    date.value = value.slice(0, 10);
    time.value = value.slice(11);
  },
);
watchEffect(() => emit('save-status', { canSave: valid.value, validating: false }));
onMounted(() => nameInput.value?.focus());

function updateName(event: Event): void {
  if ((event as InputEvent).isComposing) return;
  const input = event.target as HTMLInputElement;
  const name = limitCountdownName(input.value);
  if (input.value !== name) input.value = name;
  emit('update-field', 'eventName', name);
}

function updateTarget(field: 'date' | 'time', value: string): void {
  const input = field === 'date' ? date : time;
  if (input.value === value) return;
  input.value = value;
  emit(
    'update-field',
    'targetDate',
    dateTimeInputIso(`${date.value}T${time.value}`, props.timeZone) ?? '',
  );
}
</script>

<template>
  <div class="countdown-editor space-y-4">
    <div class="h-24 rounded-[var(--radius-widget)] bg-[var(--meowv-os-input-bg)]">
      <CountdownWidget :item="previewItem" size="small" :language="language" :t="t" />
    </div>

    <div>
      <label class="meowv-os-section-label ml-1" :for="`${id}-event-name`">{{
        t('widget.countdown.eventName')
      }}</label>
      <input
        :id="`${id}-event-name`"
        ref="nameInput"
        class="meowv-os-input"
        name="eventName"
        type="text"
        :value="eventName"
        :placeholder="t('widget.countdown.unnamed')"
        @input="updateName"
        @compositionend="updateName"
      />
    </div>

    <div class="countdown-editors">
      <DatePicker
        name="targetDate"
        :label="t('widget.countdown.targetDate')"
        required
        :model-value="date"
        :today="today"
        :language="language"
        :t="t"
        :invalid="!valid"
        :described-by="!valid ? `${id}-date-error` : undefined"
        @update:model-value="updateTarget('date', $event)"
      />
      <TimePicker
        name="targetTime"
        :label="t('widget.countdown.targetTime')"
        required
        :model-value="time"
        :t="t"
        :invalid="!valid"
        :described-by="!valid ? `${id}-date-error` : undefined"
        @update:model-value="updateTarget('time', $event)"
      />
    </div>
    <p v-if="!valid" :id="`${id}-date-error`" class="text-xs text-[var(--meowv-os-danger)]">
      {{ t('widget.config.invalidDate') }}
    </p>
  </div>
</template>

<style scoped>
.countdown-editor {
  container-type: inline-size;
}
.countdown-editors {
  display: grid;
  grid-template-columns: minmax(0, 65fr) minmax(0, 35fr);
  gap: 10px;
}
@container (width < 260px) {
  .countdown-editors {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
