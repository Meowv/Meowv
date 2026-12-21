<script setup lang="ts">
import { computed, onMounted, useId, useTemplateRef, watch } from 'vue';
import type { Translate } from '@/i18n';

type Part = 'hour' | 'minute';

const props = defineProps<{ value: string; t: Translate }>();
const emit = defineEmits<{ select: [value: string] }>();
const id = useId();
const hour = useTemplateRef('hour');
const minute = useTemplateRef('minute');
const rowHeight = 32;
const columns = [
  { part: 'hour', limit: 24, label: 'picker.hour' },
  { part: 'minute', limit: 60, label: 'picker.minute' },
] as const;
const selection = computed(() => {
  const parts = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(props.value);
  return { hour: Number(parts?.[1] ?? 0), minute: Number(parts?.[2] ?? 0) };
});
const pad = (value: number) => String(value).padStart(2, '0');

function scroller(part: Part): HTMLElement | null {
  return (part === 'hour' ? hour.value : minute.value)?.[0] ?? null;
}

function syncScroll(): void {
  for (const { part } of columns) {
    const lane = scroller(part);
    if (lane && Math.round(lane.scrollTop / rowHeight) !== selection.value[part]) {
      lane.scrollTop = selection.value[part] * rowHeight;
    }
  }
}

onMounted(syncScroll);
watch(selection, syncScroll, { flush: 'post' });

function select(part: Part, value: number): void {
  const next = { ...selection.value, [part]: value };
  const text = `${pad(next.hour)}:${pad(next.minute)}`;
  if (text !== props.value) emit('select', text);
}

function selectOption(part: Part, value: number): void {
  select(part, value);
  scroller(part)?.focus({ preventScroll: true });
}

function onScroll(part: Part, event: Event, limit: number): void {
  const lane = event.currentTarget as HTMLElement;
  const value = Math.max(0, Math.min(limit - 1, Math.round(lane.scrollTop / rowHeight)));
  if (value !== selection.value[part]) select(part, value);
}

function onKeydown(part: Part, event: KeyboardEvent, limit: number): void {
  const current = selection.value[part];
  const values: Record<string, number> = {
    ArrowUp: current - 1,
    ArrowDown: current + 1,
    PageUp: current - 5,
    PageDown: current + 5,
    Home: 0,
    End: limit - 1,
  };
  const next = values[event.key];
  if (next === undefined) return;
  event.preventDefault();
  select(part, Math.max(0, Math.min(limit - 1, next)));
}
</script>

<template>
  <div class="time-picker-panel" :style="{ '--time-row': rowHeight + 'px' }">
    <div v-for="{ part, limit, label } in columns" :key="part" class="time-picker-column">
      <div :id="`${id}-${part}`" class="time-picker-label">{{ t(label) }}</div>
      <div class="time-picker-lane">
        <div
          :ref="part"
          class="time-picker-scroll"
          role="listbox"
          :aria-labelledby="`${id}-${part}`"
          :aria-activedescendant="`${id}-${part}-${selection[part]}`"
          :data-picker-focus="part === 'hour' ? '' : undefined"
          :data-time-part="part"
          tabindex="0"
          @scroll="onScroll(part, $event, limit)"
          @keydown="onKeydown(part, $event, limit)"
        >
          <div
            v-for="entry in limit"
            :id="`${id}-${part}-${entry - 1}`"
            :key="entry"
            class="time-picker-option"
            role="option"
            :aria-selected="entry - 1 === selection[part]"
            @click="selectOption(part, entry - 1)"
          >
            {{ pad(entry - 1) }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.time-picker-panel {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
.time-picker-label {
  padding-block: 2px 4px;
  color: var(--text-secondary);
  font-size: var(--text-caption-size);
}
.time-picker-lane {
  position: relative;
}
.time-picker-lane::before {
  position: absolute;
  inset: calc(2 * var(--time-row)) 0 auto;
  height: var(--time-row);
  border-radius: 8px;
  background: var(--meowv-os-selected);
  content: '';
  pointer-events: none;
}
.time-picker-scroll {
  position: relative;
  height: calc(5 * var(--time-row));
  overflow: hidden auto;
  overscroll-behavior: contain;
  padding-block: calc(2 * var(--time-row));
  scroll-snap-type: y mandatory;
  scrollbar-width: none;
  touch-action: pan-y;
}
.time-picker-option {
  display: grid;
  height: var(--time-row);
  place-items: center;
  color: var(--text-secondary);
  font-size: var(--text-headline-size);
  scroll-snap-align: center;
  cursor: pointer;
}
.time-picker-option:hover,
.time-picker-option[aria-selected='true'] {
  color: var(--text);
}
.time-picker-option[aria-selected='true'] {
  font-weight: 600;
}
</style>
