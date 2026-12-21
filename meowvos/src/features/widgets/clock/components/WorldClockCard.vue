<script setup lang="ts">
import { computed } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import type { WorldClockReading } from '../types';

const props = defineProps<{
  reading: WorldClockReading;
  selected: boolean;
  t: Translate;
}>();

const emit = defineEmits<{
  select: [id: string, event: MouseEvent];
  menu: [id: string, event: MouseEvent | KeyboardEvent];
  shift: [id: string, offset: number];
}>();

const label = computed(() => {
  const { city, time, date, offset, difference, daytime } = props.reading;
  return `${props.t('clockApp.cardLabel', { city, time, date, offset, difference })}，${
    daytime ? props.t('clockApp.daytime') : props.t('clockApp.night')
  }`;
});

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault();
    emit('menu', props.reading.id, event);
    return;
  }
  if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
  event.preventDefault();
  emit('shift', props.reading.id, event.key === 'ArrowUp' ? -1 : 1);
}
</script>

<template>
  <li
    class="world-clock-card"
    :data-clock-city="reading.id"
    :data-day="reading.daytime ? 'day' : 'night'"
    :data-selected="selected ? '' : undefined"
    @click="emit('select', reading.id, $event)"
    @contextmenu.prevent.stop="emit('menu', reading.id, $event)"
    @keydown="onKeydown"
  >
    <button type="button" class="city-select" :aria-label="label" :aria-pressed="selected" />
    <div class="world-clock-card-head">
      <span class="world-clock-card-place">
        <UiIcon
          class="world-clock-card-daylight"
          :name="reading.daytime ? 'sun' : 'moon'"
          :size="14"
          aria-hidden="true"
        />
        <span class="world-clock-card-city">{{ reading.city }}</span>
        <span v-if="reading.country" class="world-clock-card-country">{{ reading.country }}</span>
      </span>
      <time class="world-clock-card-time" :datetime="reading.time">{{ reading.time }}</time>
      <button
        type="button"
        class="city-actions"
        aria-haspopup="menu"
        :aria-label="t('clockApp.cityActions', { city: reading.city })"
        @pointerdown.stop
        @click.stop="emit('menu', reading.id, $event)"
      >
        <UiIcon name="more" :size="18" />
      </button>
    </div>
    <div class="world-clock-card-foot">
      <span class="world-clock-card-date">{{ reading.date }}</span>
      <span class="world-clock-card-meta">
        <span class="world-clock-card-offset">{{ reading.offset }}</span>
        <span class="world-clock-card-diff">{{ reading.difference }}</span>
        <span v-if="reading.dayDelta" class="world-clock-card-day">{{ reading.dayLabel }}</span>
      </span>
    </div>
  </li>
</template>

<style scoped>
.world-clock-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px 11px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: calc(var(--radius-widget) - 4px);
  background: color-mix(in srgb, var(--meowv-os-raised) 58%, transparent);
  color: var(--text);
  container-type: inline-size;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out);
}

@media (hover: hover) {
  .world-clock-card:hover {
    background: color-mix(in srgb, var(--meowv-os-raised) 78%, transparent);
  }
}

.city-select {
  position: absolute;
  inset: 0;
  width: 100%;
  border-radius: inherit;
  cursor: pointer;
}
.world-clock-card[data-selected] {
  border-color: var(--meowv-os-accent);
  background:
    var(--glass-reflection), linear-gradient(var(--meowv-os-selected), var(--meowv-os-selected)),
    color-mix(in srgb, var(--meowv-os-raised) 58%, transparent);
}
.world-clock-card:has(.city-select:focus-visible) {
  background: var(--meowv-os-focus);
}

.world-clock-card-head {
  display: flex;
  align-items: center;
  gap: 5px;
}
.city-actions {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  color: var(--text-secondary);
}
.city-actions:hover,
.city-actions:focus-visible {
  background: var(--meowv-os-selected);
  color: var(--text);
}
@container (max-width: 320px) {
  .world-clock-card-offset,
  .world-clock-card-country {
    display: none;
  }
  .world-clock-card-foot {
    gap: 4px;
  }
}

.world-clock-card-place {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
}

.world-clock-card-daylight {
  flex: none;
  align-self: center;
  color: var(--text-muted);
}

.world-clock-card[data-day='day'] .world-clock-card-daylight {
  color: color-mix(in srgb, var(--meowv-os-accent) 82%, var(--text));
}

.world-clock-card-city {
  overflow: hidden;
  font-size: var(--text-body-size);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.world-clock-card-country {
  flex: none;
  color: var(--text-muted);
  font-size: var(--text-micro-size);
}

.world-clock-card-time {
  margin-inline-start: auto;
  flex: none;
  color: var(--text);
  font-size: clamp(20px, calc(6.6cqw + var(--ui-text-step)), 30px);
  font-variant-numeric: tabular-nums;
  font-weight: var(--font-weight-medium);
  letter-spacing: -0.02em;
  line-height: var(--leading-display);
}

.world-clock-card-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  color: var(--text-muted);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.world-clock-card-date {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.world-clock-card-meta {
  display: flex;
  flex: none;
  align-items: baseline;
  gap: 8px;
}

.world-clock-card-diff {
  color: var(--text-secondary);
}

.world-clock-card-day {
  padding: 0 5px;
  border-radius: 6px;
  background: var(--meowv-os-selected);
  color: var(--text-secondary);
  font-size: 10.5px;
  line-height: 1.5;
}
</style>
