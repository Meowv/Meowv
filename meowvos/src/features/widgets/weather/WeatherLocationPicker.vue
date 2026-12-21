<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue';
import type { WeatherPayload } from '@/core/api/types';
import { meowvOSApi } from '@/core/api';
import type { WeatherLocationOption } from '@/domain/widget';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { loadWeather } from './loadWeather';
import { isWeatherLocationOption } from './weatherConfig';

const props = defineProps<{
  selected?: WeatherLocationOption;
  mode?: 'app';
  knownIds?: ReadonlySet<number>;
  limitReached?: boolean;
  initialQuery: string;
  language: 'zh' | 'en';
  t: Translate;
}>();
const emit = defineEmits<{
  select: [location?: WeatherLocationOption, verified?: WeatherPayload];
  searchActive: [active: boolean];
  validating: [active: boolean, location?: WeatherLocationOption];
}>();

const query = ref(props.initialQuery);
const searching = computed(() => props.mode === 'app' && !!query.value.trim());
const results = ref<WeatherLocationOption[]>([]);
const state = ref<
  'idle' | 'searching' | 'results' | 'noResults' | 'searchError' | 'validating' | 'validationError'
>('idle');
const input = ref<HTMLInputElement>();
const validatingLocation = ref<WeatherLocationOption>();
const resultId = useId();
const highlighted = ref(-1);
let timer: ReturnType<typeof setTimeout> | undefined;
let request: AbortController | undefined;
let failedLocation: WeatherLocationOption | undefined;
let composing = false;

function cancel() {
  clearTimeout(timer);
  request?.abort();
  request = undefined;
  validatingLocation.value = undefined;
  emit('validating', false);
}

function scheduleSearch(delay = 350) {
  cancel();
  results.value = [];
  highlighted.value = -1;
  const term = query.value.trim();
  state.value = 'idle';
  if (composing || (props.mode !== 'app' && props.selected) || term.length < 2) return;
  const pending = new AbortController();
  request = pending;
  state.value = 'searching';
  timer = setTimeout(async () => {
    try {
      const { items } = await meowvOSApi.weather.searchLocations(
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
  if (props.mode === 'app') {
    scheduleSearch();
    return;
  }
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

function applySelection(location: WeatherLocationOption, reading?: WeatherPayload) {
  query.value = props.mode === 'app' ? '' : location.name;
  results.value = [];
  state.value = 'idle';
  emit('select', location, reading);
}

async function select(location: WeatherLocationOption) {
  if (props.knownIds?.has(location.id)) {
    cancel();
    applySelection(location);
    return;
  }
  if (props.limitReached || state.value === 'validating') return;
  cancel();
  const pending = new AbortController();
  request = pending;
  state.value = 'validating';
  validatingLocation.value = location;
  emit('validating', true, location);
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
    applySelection(location, reading);
  } catch {
    if (pending.signal.aborted) return;
    failedLocation = location;
    state.value = 'validationError';
  } finally {
    if (!pending.signal.aborted) {
      validatingLocation.value = undefined;
      emit('validating', false);
    }
  }
}

function clear() {
  changeQuery('');
  input.value?.focus();
}

function onKeydown(event: KeyboardEvent) {
  if (props.mode !== 'app' || event.isComposing) return;
  if (event.key === 'Escape' && query.value) {
    event.preventDefault();
    event.stopPropagation();
    clear();
    return;
  }
  if (!results.value.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    highlighted.value = Math.max(0, Math.min(results.value.length - 1, highlighted.value + step));
    document
      .getElementById(`${resultId}-${highlighted.value}`)
      ?.scrollIntoView?.({ block: 'nearest' });
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const location = results.value[Math.max(0, highlighted.value)];
    if (location) void select(location);
  }
}

watch(query, (value) => {
  if (props.mode === 'app') emit('searchActive', !!value.trim());
});
defineExpose({ focus: () => input.value?.focus() });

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
  <div
    class="weather-picker"
    :class="{ 'weather-picker--app': mode === 'app', 'weather-picker--searching': searching }"
  >
    <div class="weather-picker-input">
      <UiIcon name="search" :size="16" />
      <input
        ref="input"
        type="search"
        maxlength="40"
        autocomplete="off"
        :aria-label="t(mode === 'app' ? 'weatherApp.search' : 'widget.weather.searchLocation')"
        :placeholder="t(mode === 'app' ? 'weatherApp.search' : 'widget.weather.searchLocation')"
        :value="query"
        :role="mode === 'app' ? 'combobox' : undefined"
        :aria-expanded="mode === 'app' ? !!results.length : undefined"
        :aria-controls="mode === 'app' && results.length ? resultId : undefined"
        :aria-activedescendant="
          mode === 'app' && highlighted >= 0 ? `${resultId}-${highlighted}` : undefined
        "
        @keydown="onKeydown"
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
    <div v-if="selected && mode !== 'app'" class="weather-picker-option weather-picker-selected">
      <span
        ><strong>{{ selected.name }}</strong
        ><small v-if="locationDetails(selected)">{{ locationDetails(selected) }}</small></span
      >
      <UiIcon name="confirm" :size="16" />
    </div>
    <ul
      v-else-if="results.length"
      :id="resultId"
      :role="mode === 'app' ? 'listbox' : undefined"
      class="meowv-os-scrollbar weather-picker-results"
      :aria-label="t('widget.weather.searchResults')"
    >
      <li
        v-for="(location, index) in results"
        :key="location.id"
        :role="mode === 'app' ? 'presentation' : undefined"
      >
        <button
          type="button"
          class="weather-picker-option"
          :id="`${resultId}-${index}`"
          :role="mode === 'app' ? 'option' : undefined"
          :aria-selected="mode === 'app' ? highlighted === index : undefined"
          :disabled="state === 'validating' || (limitReached && !knownIds?.has(location.id))"
          @click="select(location)"
        >
          <span
            ><strong>{{ location.name }}</strong
            ><small v-if="locationDetails(location)">{{ locationDetails(location) }}</small></span
          >
        </button>
      </li>
    </ul>
    <p v-if="results.length && limitReached" class="weather-picker-status" role="status">
      {{ t('weatherApp.locationLimit') }}
    </p>
    <p
      v-if="state === 'searching' || state === 'validating'"
      class="weather-picker-status"
      role="status"
    >
      {{
        state === 'validating'
          ? t('widget.weather.validatingLocation', { city: validatingLocation?.name ?? '' })
          : t('widget.weather.searching')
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
        state === 'searchError'
          ? t('widget.weather.searchFailed')
          : t('weatherApp.forecastError', {
              city: failedLocation?.name ?? '',
              reason: t('widget.weather.unavailable'),
            })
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
  border-top: 1px solid var(--meowv-os-control);
  padding: 6px 8px;
}
.weather-picker-input {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  padding-inline: 9px;
  color: var(--text-secondary);
  background: var(--meowv-os-control);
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
  min-height: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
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
.weather-picker-option[aria-selected='true'],
.weather-picker-selected {
  background: var(--meowv-os-tile);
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
  font-size: var(--text-caption-size);
}
.weather-picker-status button {
  margin-inline-start: 4px;
  text-decoration: underline;
}
/* The app search shares its sidebar material and focus treatment. */
.weather-picker--app {
  --text: var(--weather-ink);
  --text-secondary: var(--weather-muted);
  --meowv-os-control: var(--weather-control);
  --meowv-os-tile: var(--weather-control-hover);
  padding: 0;
  border: 0;
}
.weather-picker--app .weather-picker-input {
  flex: none;
  min-height: 38px;
  border-radius: var(--desktop-control-radius);
}
.weather-picker--app .weather-picker-input:focus-within {
  box-shadow: inset 0 0 0 2px var(--weather-accent-soft);
}
.weather-picker--app .weather-picker-input input {
  align-self: stretch;
  outline: none;
}
.weather-picker--app .weather-picker-input button {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  margin-inline-end: -5px;
  padding: 0;
  border-radius: calc(var(--desktop-control-radius) - 2px);
}
.weather-picker--app .weather-picker-input button:hover {
  background: var(--weather-control-hover);
}
.weather-picker--app .weather-picker-option {
  min-height: 44px;
  border-radius: var(--desktop-control-radius);
}
.weather-picker--app .weather-picker-option span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.weather-picker--app .weather-picker-option[aria-selected='true'] {
  box-shadow: inset 0 0 0 1px var(--weather-accent-soft);
}
.weather-picker--app.weather-picker--searching {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}
.weather-picker--app.weather-picker--searching .weather-picker-results {
  flex: 1 1 auto;
  min-height: 0;
  max-height: none;
}
.weather-picker--app .weather-picker-status {
  flex: none;
}
.weather-picker--app .weather-picker-status button {
  min-height: 30px;
  padding-inline: 6px;
  border-radius: var(--desktop-control-radius);
  background: var(--weather-control);
  color: var(--weather-accent-soft);
}
</style>
