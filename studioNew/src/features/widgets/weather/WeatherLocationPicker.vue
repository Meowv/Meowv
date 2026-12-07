<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { studioApi } from '@/core/api';
import type { WeatherLocationOption } from '@/domain/widget';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { loadWeather } from './loadWeather';
import { isWeatherLocationOption } from './weatherConfig';

const props = defineProps<{
  selected?: WeatherLocationOption;
  initialQuery: string;
  language: 'zh' | 'en';
  t: Translate;
}>();
const emit = defineEmits<{
  select: [location?: WeatherLocationOption];
  validating: [active: boolean];
}>();

const query = ref(props.initialQuery);
const results = ref<WeatherLocationOption[]>([]);
const state = ref<
  'idle' | 'searching' | 'results' | 'noResults' | 'searchError' | 'validating' | 'validationError'
>('idle');
const input = ref<HTMLInputElement>();
let timer: ReturnType<typeof setTimeout> | undefined;
let request: AbortController | undefined;
let failedLocation: WeatherLocationOption | undefined;
let composing = false;

function cancel() {
  clearTimeout(timer);
  request?.abort();
  request = undefined;
  emit('validating', false);
}

function scheduleSearch(delay = 350) {
  cancel();
  results.value = [];
  const term = query.value.trim();
  state.value = 'idle';
  if (composing || props.selected || term.length < 2) return;
  const pending = new AbortController();
  request = pending;
  state.value = 'searching';
  timer = setTimeout(async () => {
    try {
      const { items } = await studioApi.weather.searchLocations(
        term,
        props.language,
        pending.signal,
      );
      if (pending.signal.aborted) return;
      if (!Array.isArray(items) || !items.every(isWeatherLocationOption))
        throw new Error('Invalid weather locations.');
      results.value = items;
      state.value = items.length ? 'results' : 'noResults';
    } catch {
      if (!pending.signal.aborted) state.value = 'searchError';
    }
  }, delay);
}

function changeQuery(text: string) {
  query.value = text;
  emit('select');
  // The parent clears the previous selection on the next render.
  if (props.selected) {
    cancel();
    results.value = [];
    state.value = 'idle';
  } else {
    scheduleSearch();
  }
}

async function select(location: WeatherLocationOption) {
  cancel();
  const pending = new AbortController();
  request = pending;
  state.value = 'validating';
  emit('validating', true);
  try {
    const reading = await loadWeather(location, props.language, pending.signal);
    if (pending.signal.aborted) return;
    if (
      reading.stale ||
      reading.location?.source !== 'manual' ||
      reading.location.latitude !== location.latitude ||
      reading.location.longitude !== location.longitude
    )
      throw new Error('Weather is unavailable for this location.');
    query.value = location.name;
    results.value = [];
    state.value = 'idle';
    emit('select', location);
  } catch {
    if (pending.signal.aborted) return;
    failedLocation = location;
    state.value = 'validationError';
  } finally {
    if (!pending.signal.aborted) emit('validating', false);
  }
}

function clear() {
  changeQuery('');
  input.value?.focus();
}

function finishComposition(event: CompositionEvent) {
  composing = false;
  changeQuery((event.target as HTMLInputElement).value);
}

function locationDetails(location: WeatherLocationOption) {
  return [
    ...new Set(
      [location.admin2, location.admin1, location.country || location.countryCode].filter(Boolean),
    ),
  ].join(props.language === 'zh' ? '，' : ', ');
}

watch(
  () => props.language,
  () => scheduleSearch(),
);
watch(
  () => props.selected,
  (value, before) => {
    if (!value && before) scheduleSearch();
  },
);
scheduleSearch();
onBeforeUnmount(cancel);
</script>

<template>
  <div class="weather-picker">
    <div class="weather-picker-input">
      <UiIcon name="search" :size="16" />
      <input
        ref="input"
        type="search"
        maxlength="40"
        autocomplete="off"
        :aria-label="t('widget.weather.searchLocation')"
        :placeholder="t('widget.weather.searchLocation')"
        :value="query"
        @input="changeQuery(($event.target as HTMLInputElement).value)"
        @compositionstart="
          composing = true;
          cancel();
          state = 'idle';
          results = [];
        "
        @compositionend="finishComposition"
      />
      <button v-if="query" type="button" :aria-label="t('common.clearSearch')" @click="clear">
        <UiIcon name="close" :size="15" />
      </button>
    </div>
    <div v-if="selected" class="weather-picker-option weather-picker-selected">
      <span
        ><strong>{{ selected.name }}</strong
        ><small v-if="locationDetails(selected)">{{ locationDetails(selected) }}</small></span
      >
      <UiIcon name="confirm" :size="16" />
    </div>
    <ul
      v-else-if="results.length"
      class="studio-scrollbar weather-picker-results"
      :aria-label="t('widget.weather.searchResults')"
    >
      <li v-for="location in results" :key="location.id">
        <button
          type="button"
          class="weather-picker-option"
          :disabled="state === 'validating'"
          @click="select(location)"
        >
          <span
            ><strong>{{ location.name }}</strong
            ><small v-if="locationDetails(location)">{{ locationDetails(location) }}</small></span
          >
        </button>
      </li>
    </ul>
    <p
      v-if="state === 'searching' || state === 'validating'"
      class="weather-picker-status"
      role="status"
    >
      {{
        t(state === 'validating' ? 'widget.weather.validatingLocation' : 'widget.weather.searching')
      }}
    </p>
    <p v-else-if="state === 'noResults'" class="weather-picker-status" role="status">
      {{ t('widget.weather.noLocations') }}
    </p>
    <p
      v-else-if="state === 'searchError' || state === 'validationError'"
      class="weather-picker-status"
      role="status"
    >
      {{
        t(state === 'searchError' ? 'widget.weather.searchFailed' : 'widget.weather.unavailable')
      }}
      <button v-if="state === 'searchError'" type="button" @click="scheduleSearch(0)">
        {{ t('common.retry') }}
      </button>
      <button v-else-if="failedLocation" type="button" @click="select(failedLocation)">
        {{ t('common.retry') }}
      </button>
    </p>
  </div>
</template>

<style scoped>
.weather-picker {
  border-top: 1px solid var(--studio-control);
  padding: 6px 8px;
}
.weather-picker-input {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  padding-inline: 9px;
  color: var(--text-secondary);
  background: var(--studio-control);
  border-radius: 8px;
}
.weather-picker-input input {
  flex: 1;
  min-width: 0;
  color: var(--text);
  outline-offset: 1px;
}
.weather-picker-input input::-webkit-search-cancel-button {
  display: none;
}
.weather-picker-input button {
  padding: 4px;
}
.weather-picker-results {
  max-height: 220px;
  margin-top: 4px;
  overflow-y: auto;
}
.weather-picker-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 42px;
  padding: 5px 9px;
  text-align: start;
  border-radius: 7px;
}
.weather-picker-option:hover,
.weather-picker-selected {
  background: var(--studio-tile);
}
.weather-picker-selected {
  margin-top: 4px;
}
.weather-picker-option small {
  display: block;
  color: var(--text-secondary);
}
.weather-picker-status {
  padding: 7px 9px 2px;
  color: var(--text-secondary);
  font-size: 12px;
}
.weather-picker-status button {
  margin-inline-start: 4px;
  text-decoration: underline;
}
</style>
