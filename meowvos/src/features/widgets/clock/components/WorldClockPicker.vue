<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { intlLocale, type Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import {
  CLOCK_CITIES,
  POPULAR_CITIES,
  cityName,
  countryName,
  searchCities,
} from '@/shared/time/timeZoneCities';

import type { ClockCity } from '../types';

const props = defineProps<{
  t: Translate;
  language: string;
  now: Date;
  /** 已添加城市的时区；用于禁用重复项。 */
  addedZones: ReadonlySet<string>;
  /** 已达城市上限。 */
  atLimit?: boolean;
  limit: number;
}>();

const emit = defineEmits<{ add: [city: ClockCity] }>();

const query = ref('');
const input = ref<HTMLInputElement>();
const locale = computed(() => intlLocale(props.language));
const results = computed(() => searchCities(query.value));
const searching = computed(() => !!query.value.trim());
const otherCities = CLOCK_CITIES.filter((city) => !city.popular);
const sections = computed(() =>
  searching.value
    ? [{ key: 'results', label: '', cities: results.value }]
    : [
        { key: 'popular', label: props.t('clockApp.popular'), cities: POPULAR_CITIES },
        { key: 'all', label: props.t('clockApp.allCities'), cities: otherCities },
      ],
);

function name(city: ClockCity): string {
  return cityName(city, props.language);
}

function country(city: ClockCity): string {
  return countryName(city, props.language);
}

/** 弹窗里只需要到分钟；秒级跳动对选城市没有意义。 */
const times = computed(() => {
  const labels = new Map<string, string>();
  for (const city of CLOCK_CITIES) {
    labels.set(
      city.timezone,
      new Intl.DateTimeFormat(locale.value, {
        timeZone: city.timezone,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(props.now),
    );
  }
  return labels;
});

function isAdded(city: ClockCity): boolean {
  return props.addedZones.has(city.timezone);
}

function choose(city: ClockCity): void {
  if (isAdded(city) || props.atLimit) return;
  emit('add', city);
}

onMounted(() => input.value?.focus());
</script>

<template>
  <div class="world-clock-picker">
    <div class="world-clock-picker-search">
      <UiIcon name="search" :size="15" aria-hidden="true" />
      <input
        ref="input"
        v-model="query"
        type="search"
        maxlength="40"
        autocomplete="off"
        spellcheck="false"
        :aria-label="t('clockApp.search')"
        :placeholder="t('clockApp.search')"
      />
      <button
        v-if="query"
        type="button"
        class="world-clock-picker-clear"
        :aria-label="t('common.clearSearch')"
        @click="query = ''"
      >
        <UiIcon name="close" :size="14" aria-hidden="true" />
      </button>
    </div>

    <div class="world-clock-picker-body meowv-os-scrollbar">
      <template v-for="(section, index) in sections" :key="section.key">
        <p
          v-if="section.label"
          class="meowv-os-section-label"
          :class="{ 'world-clock-picker-label': index > 0 }"
        >
          {{ section.label }}
        </p>
        <ul v-if="section.cities.length" class="world-clock-picker-list">
          <li v-for="city in section.cities" :key="city.id">
            <button
              type="button"
              class="world-clock-picker-row"
              :disabled="isAdded(city) || atLimit"
              :aria-label="
                isAdded(city) ? t('clockApp.added') : t('clockApp.add', { city: name(city) })
              "
              @click="choose(city)"
            >
              <span class="world-clock-picker-place">
                <span class="world-clock-picker-city">{{ name(city) }}</span>
                <span
                  v-if="country(city) && country(city) !== name(city)"
                  class="world-clock-picker-country"
                >
                  {{ country(city) }}
                </span>
              </span>
              <span class="world-clock-picker-zone">{{ city.timezone }}</span>
              <time class="world-clock-picker-time">{{ times.get(city.timezone) }}</time>
              <span class="world-clock-picker-action">
                <UiIcon v-if="isAdded(city)" name="confirm" :size="14" aria-hidden="true" />
                <UiIcon v-else name="add" :size="14" aria-hidden="true" />
              </span>
            </button>
          </li>
        </ul>
        <p v-else class="world-clock-picker-status" role="status">
          {{ t('clockApp.noResults') }}
        </p>
      </template>

      <p v-if="atLimit" class="world-clock-picker-status" role="status">
        {{ t('clockApp.limit', { count: limit }) }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.world-clock-picker {
  display: flex;
  min-height: 0;
  height: 100%;
  flex-direction: column;
  padding: 12px 14px 14px;
}

.world-clock-picker-search {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding-inline: 10px;
  border-radius: var(--radius-control);
  background: var(--meowv-os-input-bg);
  color: var(--text-muted);
}

.world-clock-picker-search:focus-within {
  box-shadow: inset 0 0 0 2px var(--meowv-os-accent);
}

.world-clock-picker-search input {
  flex: 1;
  min-width: 0;
  background: none;
  color: var(--text);
  font-size: var(--text-control-size);
  outline: none;
}

.world-clock-picker-search input::-webkit-search-cancel-button {
  display: none;
}

.world-clock-picker-clear {
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 6px;
}

.world-clock-picker-clear:hover {
  background: var(--meowv-os-hover);
}

.world-clock-picker-body {
  flex: 1 1 auto;
  min-height: 0;
  margin-top: 10px;
  overflow: hidden auto;
  overscroll-behavior: contain;
}

.world-clock-picker-label {
  margin-top: 14px;
}

.world-clock-picker-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.world-clock-picker-row {
  display: grid;
  width: 100%;
  min-height: 40px;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) auto 20px;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border-radius: var(--radius-control);
  text-align: start;
  transition: background-color var(--duration-fast) var(--ease-out);
}

.world-clock-picker-row:hover:not(:disabled) {
  background: var(--meowv-os-hover);
}

.world-clock-picker-row:focus-visible {
  background: var(--meowv-os-selected);
}

.world-clock-picker-row:disabled {
  cursor: default;
  opacity: 0.55;
}

.world-clock-picker-place {
  display: flex;
  min-width: 0;
  align-items: baseline;
  gap: 6px;
}

.world-clock-picker-city {
  overflow: hidden;
  color: var(--text);
  font-size: var(--text-control-size);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.world-clock-picker-country {
  flex: none;
  color: var(--text-muted);
  font-size: var(--text-micro-size);
}

.world-clock-picker-zone {
  overflow: hidden;
  color: var(--text-muted);
  font-size: var(--text-micro-size);
  font-variant-numeric: tabular-nums;
  text-align: end;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.world-clock-picker-time {
  color: var(--text-secondary);
  font-size: var(--text-caption-size);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.world-clock-picker-action {
  display: grid;
  place-items: center;
  color: var(--text-muted);
}

.world-clock-picker-row:hover:not(:disabled) .world-clock-picker-action {
  color: var(--meowv-os-accent);
}

.world-clock-picker-status {
  padding: 10px 8px;
  color: var(--text-muted);
  font-size: var(--text-caption-size);
}

@media (max-width: 480px) {
  .world-clock-picker-row {
    grid-template-columns: minmax(0, 1fr) auto 20px;
  }

  .world-clock-picker-zone {
    display: none;
  }
}
</style>
