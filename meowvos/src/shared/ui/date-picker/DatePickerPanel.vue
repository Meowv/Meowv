<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue';
import { intlLocale, type Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import {
  datePickerValue,
  movePickerDay,
  parsePickerDate,
  pickerDate,
  pickerMonthDays,
} from './datePickerUtils';

type View = 'day' | 'month' | 'year';

const props = defineProps<{ value: string; today: string; language: string; t: Translate }>();
const emit = defineEmits<{ select: [value: string] }>();
const initial = parsePickerDate(props.value) ?? parsePickerDate(props.today) ?? new Date();
const year = ref(initial.getUTCFullYear());
const month = ref(initial.getUTCMonth());
const view = ref<View>('day');
const panel = useTemplateRef('panel');
const selectedDate = computed(() => parsePickerDate(props.value));
const yearStart = computed(() => Math.floor((year.value - 1) / 12) * 12 + 1);
const years = computed(() =>
  Array.from(
    { length: Math.min(12, 10_000 - yearStart.value) },
    (_, index) => yearStart.value + index,
  ),
);
const days = computed(() => pickerMonthDays(year.value, month.value));
const dayFocus = ref(datePickerValue(initial));
const locale = computed(() => intlLocale(props.language));
const formatters = computed(() => ({
  weekday: new Intl.DateTimeFormat(locale.value, { weekday: 'narrow', timeZone: 'UTC' }),
  month: new Intl.DateTimeFormat(locale.value, { month: 'long', timeZone: 'UTC' }),
  year: new Intl.DateTimeFormat(locale.value, { year: 'numeric', timeZone: 'UTC' }),
  full: new Intl.DateTimeFormat(locale.value, { dateStyle: 'full', timeZone: 'UTC' }),
}));
const weekdays = computed(() =>
  Array.from({ length: 7 }, (_, index) =>
    formatters.value.weekday.format(pickerDate(2024, 0, 1 + index)),
  ),
);
const canStep = (direction: number) => {
  if (view.value === 'year')
    return direction < 0 ? yearStart.value > 1 : yearStart.value + 12 <= 9999;
  if (view.value === 'month') return validYear(year.value + direction);
  return validYear(pickerDate(year.value, month.value + direction).getUTCFullYear());
};

function validYear(value: number): boolean {
  return value >= 1 && value <= 9999;
}

function setCursor(date: Date): void {
  year.value = date.getUTCFullYear();
  month.value = date.getUTCMonth();
  dayFocus.value = datePickerValue(date);
}

function step(direction: number): void {
  if (!canStep(direction)) return;
  if (view.value === 'day') setCursor(pickerDate(year.value, month.value + direction));
  else
    setCursor(pickerDate(year.value + direction * (view.value === 'year' ? 12 : 1), month.value));
}

function openView(next: View): void {
  view.value = next;
  void nextTick(() =>
    panel.value?.querySelector<HTMLElement>('[data-picker-focus]')?.focus({ preventScroll: true }),
  );
}

function moveDay(event: KeyboardEvent, from: Date): void {
  const offsets: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
  };
  const offset = offsets[event.key];
  if (!offset) return;
  event.preventDefault();
  const next = movePickerDay(from, offset);
  if (!validYear(next.getUTCFullYear())) return;
  setCursor(next);
  openView('day');
}
</script>

<template>
  <div ref="panel" class="date-picker-panel">
    <div class="date-picker-header">
      <button
        type="button"
        :aria-label="t('picker.previous')"
        :disabled="!canStep(-1)"
        @click="step(-1)"
      >
        <UiIcon name="chevron-left" :size="16" />
      </button>
      <div class="date-picker-heading">
        <span v-if="view === 'year'">{{ yearStart }} – {{ years.at(-1) }}</span>
        <template v-else>
          <button type="button" :aria-label="t('picker.chooseYear')" @click="openView('year')">
            {{ formatters.year.format(pickerDate(year, month)) }}
          </button>
          <button
            v-if="view === 'day'"
            type="button"
            :aria-label="t('picker.chooseMonth')"
            @click="openView('month')"
          >
            {{ formatters.month.format(pickerDate(year, month)) }}
          </button>
        </template>
      </div>
      <button type="button" :aria-label="t('picker.next')" :disabled="!canStep(1)" @click="step(1)">
        <UiIcon name="chevron-right" :size="16" />
      </button>
    </div>

    <template v-if="view === 'day'">
      <div class="date-picker-days date-picker-weekdays" aria-hidden="true">
        <span v-for="(label, index) in weekdays" :key="index">{{ label }}</span>
      </div>
      <div class="date-picker-days">
        <button
          v-for="day in days"
          :key="day.getTime()"
          type="button"
          :disabled="!validYear(day.getUTCFullYear())"
          :class="{ 'outside-month': day.getUTCMonth() !== month }"
          :aria-label="formatters.full.format(day)"
          :aria-current="datePickerValue(day) === today ? 'date' : undefined"
          :aria-pressed="datePickerValue(day) === value"
          :data-picker-focus="datePickerValue(day) === dayFocus ? '' : undefined"
          :tabindex="datePickerValue(day) === dayFocus ? 0 : -1"
          @keydown="moveDay($event, day)"
          @click="emit('select', datePickerValue(day))"
        >
          {{ day.getUTCDate() }}
        </button>
      </div>
      <button class="date-picker-today" type="button" @click="emit('select', today)">
        {{ t('picker.today') }}
      </button>
    </template>

    <div v-else-if="view === 'month'" class="date-picker-periods">
      <button
        v-for="index in 12"
        :key="index"
        type="button"
        :aria-pressed="
          selectedDate?.getUTCFullYear() === year && selectedDate.getUTCMonth() === index - 1
        "
        :data-picker-focus="index === month + 1 ? '' : undefined"
        @click="
          setCursor(pickerDate(year, index - 1));
          openView('day');
        "
      >
        {{ formatters.month.format(pickerDate(year, index - 1)) }}
      </button>
    </div>

    <div v-else class="date-picker-periods">
      <button
        v-for="option in years"
        :key="option"
        type="button"
        :aria-pressed="option === selectedDate?.getUTCFullYear()"
        :data-picker-focus="option === year ? '' : undefined"
        @click="
          setCursor(pickerDate(option, month));
          openView('month');
        "
      >
        {{ option }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.date-picker-panel {
  font-size: var(--text-caption-size);
  font-variant-numeric: tabular-nums;
  text-align: center;
}
.date-picker-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  margin-bottom: 4px;
}
.date-picker-heading {
  display: flex;
  font-weight: 600;
}
.date-picker-panel button {
  display: inline-grid;
  min-height: 32px;
  place-items: center;
  border-radius: 8px;
}
.date-picker-header button {
  min-width: 30px;
  padding-inline: 4px;
}
.date-picker-panel button:disabled {
  opacity: 0.3;
}
.date-picker-panel button:enabled:hover {
  background: var(--meowv-os-hover);
}
.date-picker-days,
.date-picker-periods {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
}
.date-picker-periods {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.date-picker-weekdays {
  padding-block: 5px;
  color: var(--text-secondary);
}
.outside-month {
  color: var(--text-muted);
}
.date-picker-panel [aria-current='date'] {
  color: var(--meowv-os-accent);
  box-shadow: inset 0 0 0 1px var(--meowv-os-accent);
  font-weight: 700;
}
.date-picker-panel [aria-pressed='true'],
.date-picker-panel [aria-pressed='true']:hover {
  color: var(--meowv-os-accent);
  background: var(--meowv-os-selected);
  font-weight: 700;
}
.date-picker-today {
  width: 100%;
  margin-top: 4px;
  color: var(--meowv-os-accent);
  font-weight: 600;
}
</style>
