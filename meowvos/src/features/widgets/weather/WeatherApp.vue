<script setup lang="ts">
import { useSidebarPresence } from '@/shared/ui/desktop-window/sidebarPresence';
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { useItemDissolve } from '@/shared/composables/useItemDissolve';
import { showToast } from '@/shared/composables/useToast';
import type { WeatherPayload } from '@/core/api/types';
import {
  isWeatherWidgetType,
  type WeatherLocationOption,
  type WidgetConfig,
  type WeatherWidgetType,
} from '@/domain/widget';
import { intlLocale } from '@/i18n';
import { UiIcon, WeatherIcon, type WeatherIconName } from '@/shared/icons';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import { useWindowCommands } from '@/shared/windows/commands';
import type { WidgetDetailEvents, WidgetDetailProps } from '../contract';
import { degrees, forecastDays, localDate, localTime, weatherTrend } from './forecastDisplay';
import {
  createWeatherAppState,
  MAX_WEATHER_LOCATIONS,
  useWeatherAppPreferences,
  type WeatherAppState,
} from './weatherAppState';
import { saveWeatherCache } from './weatherCache';
import { weatherQuery } from './weatherConfig';
import { useWeather, weatherQueryKey } from './useWeather';
import { readingIcon, sceneFor, weatherLocationLabel } from './weatherScenes';
import WeatherAppHourly from './WeatherAppHourly.vue';
import WeatherAppMetrics from './WeatherAppMetrics.vue';
import WeatherCityCard from './WeatherCityCard.vue';
import WeatherDailyList from './WeatherDailyList.vue';
import WeatherLocationPicker from './WeatherLocationPicker.vue';
import WeatherScene from './WeatherScene.vue';
import './weatherPalette.css';
import './weatherApp.css';

const props = defineProps<WidgetDetailProps & { detailState?: WeatherAppState }>();
const emit = defineEmits<WidgetDetailEvents>();
const frame = props.detailState ?? createWeatherAppState();
const boot = inject(BOOT_RESULT_KEY, undefined);
const { preferences, ready, saveFailed, update } = useWeatherAppPreferences();
const root = ref<HTMLElement>();
const main = ref<HTMLElement>();
const dissolveLayer = ref<HTMLElement | null>(null);
const dragLayer = ref<HTMLElement>();
const dissolve = useItemDissolve(dissolveLayer);
const picker = ref<InstanceType<typeof WeatherLocationPicker>>();
const now = ref(Date.now());
const pageVisible = ref(!document.hidden);
const language = computed(() => (props.language === 'zh' ? 'zh' : 'en'));
const unit = computed(() => preferences.value.unit);
const searching = ref(false);
const validationTarget = shallowRef<WeatherLocationOption>();
const transient = shallowRef<WeatherLocationOption | string>();
const knownIds = computed(() => new Set(preferences.value.locations.map(({ id }) => id)));
const sidebar = computed(() => (frame.narrow ? frame.drawerOpen : frame.sidebarOpen));
const locationsPanel = ref<HTMLElement>();
const sidebarMounted = useSidebarPresence(sidebar, locationsPanel);
const active = computed(() => !props.minimized && pageVisible.value);
let observer: ResizeObserver | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

const query = computed(
  () =>
    transient.value ??
    preferences.value.locations.find(({ id }) => id === preferences.value.selectedLocationId) ??
    '',
);
const { reading, state, refresh } = useWeather(
  () => [query.value, language.value],
  () => ready.value,
);
const selectedName = computed(() => {
  const location = query.value;
  return typeof location === 'string'
    ? location || props.t('weatherApp.myLocation')
    : location.name;
});
const weatherTheme = ref<WeatherIconName>('cloudy');
const dates = computed(() => localDate(now.value, reading.value?.location));
const days = computed(() => (reading.value ? forecastDays(reading.value, dates.value) : []));
const today = computed(() => days.value.find((day) => day.date === dates.value));
const fresh = computed(
  () =>
    !!reading.value && !reading.value.stale && now.value - reading.value.updatedAt < 60 * 60_000,
);
const sameDay = computed(
  () => reading.value && localDate(reading.value.updatedAt, reading.value.location) === dates.value,
);
const trend = computed(
  () => reading.value && weatherTrend(reading.value, now.value, dates.value, fresh.value),
);
const automaticLabel = computed(() =>
  props.t(weatherLocationLabel(reading.value?.location?.source)),
);
const high = computed(() => today.value?.high ?? (sameDay.value ? reading.value?.high : undefined));
const low = computed(() => today.value?.low ?? (sameDay.value ? reading.value?.low : undefined));

watch(
  reading,
  (value) => {
    if (!value) return;
    weatherTheme.value = readingIcon(value);
    frame.scene = sceneFor(value);
  },
  { immediate: true },
);
watch(
  () => preferences.value.sidebarOpen,
  (open) => {
    frame.sidebarOpen = open;
  },
  { immediate: true },
);
watch(
  () => props.item.id,
  () => {
    // A widget can open a city without changing the saved list or the app's default city.
    const config = props.item.widgetConfig;
    transient.value =
      config && isWeatherWidgetType(config.widgetType)
        ? weatherQuery(config as WidgetConfig<WeatherWidgetType>) || undefined
        : undefined;
  },
  { immediate: true },
);
watch(ready, (value) => {
  if (!value) searching.value = false;
});
watch(query, () => {
  if (main.value) main.value.scrollTop = 0;
});
watch(sidebar, (visible) => {
  if (!visible) {
    searching.value = false;
    menu.value = undefined;
    dissolve.clear();
    finishDrag();
  } else if (frame.narrow) {
    void nextTick(() => picker.value?.focus());
  }
});

frame.setSidebar = (open) => {
  if (frame.narrow) frame.drawerOpen = open;
  else update({ sidebarOpen: open });
};

const units = ['C', 'F'] as const;
type TemperatureUnit = (typeof units)[number];
function unitLabel(value: TemperatureUnit) {
  return props.t(value === 'C' ? 'widget.weather.celsius' : 'widget.weather.fahrenheit');
}
function setUnit(value: TemperatureUnit) {
  if (ready.value && unit.value !== value) update({ unit: value });
}
useWindowCommands(
  () => [
    {
      id: 'view.toggle-sidebar',
      section: 'view',
      label: props.t(sidebar.value ? 'weatherApp.hideLocations' : 'weatherApp.showLocations'),
      icon: 'layout-sidebar',
      expanded: sidebar.value,
      enabled: ready.value,
      invoke: () => frame.setSidebar(!sidebar.value),
    },
    ...units.map((value) => ({
      id: 'view.unit.' + value,
      section: 'view' as const,
      label: unitLabel(value),
      icon: 'temperature-range' as const,
      checked: unit.value === value,
      radio: true,
      enabled: ready.value,
      invoke: () => setUnit(value),
    })),
  ],
  () => weatherQueryKey([query.value, language.value]),
);

function setValidationTarget(validating: boolean, location?: WeatherLocationOption) {
  validationTarget.value = validating ? location : undefined;
}

function closeDrawer() {
  frame.drawerOpen = false;
  void nextTick(() =>
    root.value
      ?.closest('[data-window-frame]')
      ?.querySelector<HTMLElement>('.weather-sidebar-action')
      ?.focus({ preventScroll: true }),
  );
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  if (gesture) {
    event.preventDefault();
    event.stopPropagation();
    finishDrag();
  } else if (frame.narrow && frame.drawerOpen) {
    event.preventDefault();
    event.stopPropagation();
    closeDrawer();
  }
}

function selectLocation(id: number | null) {
  transient.value = undefined;
  update({ selectedLocationId: id });
  if (frame.narrow) closeDrawer();
}

function addLocation(option?: WeatherLocationOption, verified?: WeatherPayload) {
  if (!option || !ready.value) return;
  const { locations } = preferences.value;
  if (knownIds.value.has(option.id)) return selectLocation(option.id);
  if (locations.length >= MAX_WEATHER_LOCATIONS || !verified) return;
  const storage = boot?.scopeStorage.value;
  if (storage) void saveWeatherCache(storage, weatherQueryKey([option, language.value]), verified);
  transient.value = undefined;
  update({ locations: [...locations, option], selectedLocationId: option.id });
  if (frame.narrow) closeDrawer();
}

function removeLocation(id: number) {
  const { locations, selectedLocationId } = preferences.value;
  const index = locations.findIndex((location) => location.id === id);
  const remaining = locations.filter((location) => location.id !== id);
  update({
    locations: remaining,
    selectedLocationId:
      selectedLocationId === id
        ? ((remaining[index] ?? remaining[index - 1])?.id ?? null)
        : selectedLocationId,
  });
}

type LocationMenuTarget = { kind: 'auto' } | { kind: 'transient' } | { kind: 'saved'; id: number };

const menu = shallowRef<{
  target: LocationMenuTarget;
  x: number;
  y: number;
  trigger: HTMLElement;
}>();
const menuEntries = computed<MenuEntry[]>(() => {
  const entries: MenuEntry[] = [
    {
      id: 'desktop',
      label: props.t('desktop.addAppShortcut'),
      icon: 'widget-add',
    },
  ];
  const target = menu.value?.target;
  if (target?.kind === 'saved' && knownIds.value.has(target.id)) {
    entries.push({
      id: 'remove',
      label: props.t('weatherApp.removeLocation'),
      icon: 'delete',
      danger: true,
      divider: true,
    });
  }
  return entries;
});

function addToDesktop(location?: WeatherLocationOption) {
  emit(
    'add-widget',
    'weather',
    'medium',
    location
      ? {
          widgetType: 'weather',
          locationMode: 'manual',
          location,
          city: location.name.length <= 40 ? location.name : '',
          unit: preferences.value.unit,
        }
      : {
          widgetType: 'weather',
          locationMode: 'auto',
          city: '',
          unit: preferences.value.unit,
        },
  );
  const city = location?.name ?? (reading.value?.city || props.t('weatherApp.myLocation'));
  showToast(props.t('weatherApp.desktopAdded', { city }), {
    kind: 'success',
    key: 'weather-added',
  });
}

function addTransientToDesktop() {
  const value = transient.value;
  if (!value) return;
  if (typeof value !== 'string') {
    addToDesktop(value);
    return;
  }
  emit('add-widget', 'weather', 'medium', {
    widgetType: 'weather',
    city: value,
    unit: preferences.value.unit,
  });
  showToast(props.t('weatherApp.desktopAdded', { city: value }), {
    kind: 'success',
    key: 'weather-added',
  });
}

function showLocationMenu(event: MouseEvent | KeyboardEvent, target: LocationMenuTarget) {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  event.preventDefault();
  event.stopPropagation();
  const trigger = event.currentTarget;
  const rect = trigger.getBoundingClientRect();
  const point =
    event instanceof MouseEvent && (event.clientX || event.clientY)
      ? { x: event.clientX, y: event.clientY }
      : { x: rect.left, y: rect.bottom };
  menu.value = { target, trigger, ...point };
}

function moveLocation(id: number, index: number) {
  const next = [...preferences.value.locations];
  const from = next.findIndex((location) => location.id === id);
  if (from < 0 || index < 0 || index >= next.length || index === from) return;
  next.splice(index, 0, next.splice(from, 1)[0]!);
  update({ locations: next });
}

function pickMenu(action: string) {
  const current = menu.value;
  menu.value = undefined;
  if (!current) return;
  const { target } = current;
  if (action === 'desktop') {
    if (target.kind === 'auto') addToDesktop();
    else if (target.kind === 'transient') addTransientToDesktop();
    else {
      const location = preferences.value.locations.find(({ id }) => id === target.id);
      if (location) addToDesktop(location);
    }
    return;
  }
  if (action !== 'remove' || target.kind !== 'saved' || !knownIds.value.has(target.id)) return;
  const next =
    current.trigger.closest('li')?.nextElementSibling ??
    current.trigger.closest('li')?.previousElementSibling;
  const snapshot = dissolve.capture(current.trigger);
  removeLocation(target.id);
  dissolve.playCaptured(String(target.id), snapshot);
  void nextTick(() => next?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }));
}

function moveWithKeyboard(event: KeyboardEvent, id: number) {
  if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
  event.preventDefault();
  const from = preferences.value.locations.findIndex((location) => location.id === id);
  if (from >= 0) moveLocation(id, from + (event.key === 'ArrowUp' ? -1 : 1));
}

const dragged = ref<number>();
const dropIndex = ref<number>();
const draggedHeight = ref(0);
interface CityDrag {
  id: number;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  button: HTMLElement;
  list: HTMLElement;
  rows: HTMLElement[];
  offsetX: number;
  offsetY: number;
}
let gesture: CityDrag | undefined;
let ghost: HTMLElement | undefined;
let dragFrame = 0;
let suppressClickId: number | undefined;

function beginDrag(event: PointerEvent, id: number) {
  if (!event.isPrimary || event.button !== 0 || event.pointerType === 'touch' || gesture) return;
  const target = event.target instanceof Element ? event.target : null;
  const button = target?.closest<HTMLElement>('.weather-city');
  const list = button?.closest<HTMLElement>('.weather-location-list');
  if (!button || !list) return;
  const rect = button.getBoundingClientRect();
  suppressClickId = undefined;
  gesture = {
    id,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    x: event.clientX,
    y: event.clientY,
    button,
    list,
    rows: Array.from(list.querySelectorAll<HTMLElement>('[data-weather-location]')),
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
  };
  button.setPointerCapture(event.pointerId);
}

function slotAt(current: CityDrag, bounds: DOMRect): number | undefined {
  const { x, y, rows } = current;
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return;
  const first = rows[0]?.getBoundingClientRect();
  if (!first || y < first.top - 4) return;
  // Only the cards move during preview. Reading the stationary list slots keeps hit testing stable.
  const index = rows.findIndex((row) => {
    const rect = row.getBoundingClientRect();
    return y < rect.top + rect.height / 2;
  });
  return index < 0 ? rows.length : index;
}

function positionGhost(current: CityDrag) {
  const layer = dragLayer.value;
  if (!ghost || !layer) return;
  const bounds = layer.getBoundingClientRect();
  const scaleX = bounds.width / layer.clientWidth || 1;
  const scaleY = bounds.height / layer.clientHeight || 1;
  const x = (current.x - current.offsetX - bounds.left) / scaleX;
  const y = (current.y - current.offsetY - bounds.top) / scaleY;
  ghost.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function previewDrag() {
  dragFrame = 0;
  if (!gesture || dragged.value == null) return;
  const { list, x, y } = gesture;
  const bounds = list.getBoundingClientRect();
  if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) {
    const velocity = y < bounds.top + 24 ? -8 : y > bounds.bottom - 24 ? 8 : 0;
    const position = list.scrollTop;
    if (velocity) list.scrollTop += velocity;
    if (list.scrollTop !== position) dragFrame = requestAnimationFrame(previewDrag);
  }
  dropIndex.value = slotAt(gesture, bounds);
  positionGhost(gesture);
}

function moveDrag(event: PointerEvent) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  gesture.x = event.clientX;
  gesture.y = event.clientY;
  if (dragged.value == null) {
    if (Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) < 5 || !dragLayer.value)
      return;
    const { button, list } = gesture;
    ghost = button.cloneNode(true) as HTMLElement;
    ghost.classList.add('weather-city-ghost');
    ghost.style.width = `${button.offsetWidth}px`;
    dragLayer.value.append(ghost);
    draggedHeight.value = button.offsetHeight + (parseFloat(getComputedStyle(list).rowGap) || 0);
    dragged.value = gesture.id;
    positionGhost(gesture);
  }
  if (!dragFrame) dragFrame = requestAnimationFrame(previewDrag);
}

const dragPreview = computed(() => {
  const index = dropIndex.value;
  if (index == null || dragged.value == null) return;
  const from = preferences.value.locations.findIndex((location) => location.id === dragged.value);
  if (from < 0) return;
  return { from, to: index - Number(from < index) };
});

function cityDragStyle(index: number) {
  const range = dragPreview.value;
  if (!range) return;
  const { from, to } = range;
  if (from < index && index <= to) return { '--weather-city-offset': `-${draggedHeight.value}px` };
  if (to <= index && index < from) return { '--weather-city-offset': `${draggedHeight.value}px` };
}

function commitDrag(event: PointerEvent) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const fromId = dragged.value;
  const index =
    fromId == null
      ? undefined
      : slotAt(
          { ...gesture, x: event.clientX, y: event.clientY },
          gesture.list.getBoundingClientRect(),
        );
  finishDrag();
  if (fromId == null || index == null) return;
  const from = preferences.value.locations.findIndex((location) => location.id === fromId);
  moveLocation(fromId, index - Number(from < index));
}

function cancelDrag(event: PointerEvent) {
  if (event.pointerId === gesture?.pointerId) finishDrag();
}

function finishDrag() {
  const current = gesture;
  gesture = undefined;
  if (dragged.value != null) suppressClickId = dragged.value;
  dragged.value = undefined;
  dropIndex.value = undefined;
  ghost?.remove();
  ghost = undefined;
  cancelAnimationFrame(dragFrame);
  dragFrame = 0;
  if (current?.button.hasPointerCapture(current.pointerId)) {
    current.button.releasePointerCapture(current.pointerId);
  }
}

function clickSavedLocation(event: MouseEvent, id: number) {
  if (event.detail && suppressClickId === id) {
    suppressClickId = undefined;
    return;
  }
  selectLocation(id);
}

function measure() {
  frame.narrow = (root.value?.clientWidth ?? 1120) < 670;
  if (!frame.narrow) frame.drawerOpen = false;
}

function syncVisibility() {
  pageVisible.value = !document.hidden;
  now.value = Date.now();
}

watch(active, (visible) => {
  if (visible) now.value = Date.now();
  else {
    menu.value = undefined;
    finishDrag();
    dissolve.clear();
  }
});

onMounted(() => {
  measure();
  if (root.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure);
    observer.observe(root.value);
  }
  timer = setInterval(() => {
    if (active.value) now.value = Date.now();
  }, 30_000);
  document.addEventListener('visibilitychange', syncVisibility);
});

onBeforeUnmount(() => {
  finishDrag();
  clearInterval(timer);
  observer?.disconnect();
  document.removeEventListener('visibilitychange', syncVisibility);
});
</script>

<template>
  <div
    ref="root"
    class="weather-app weather-palette"
    :data-narrow="frame.narrow"
    :data-sidebar="sidebar"
    :data-weather-theme="weatherTheme"
    @keydown="onKeydown"
  >
    <WeatherScene :scene="frame.scene" :active="active" :theme="weatherTheme" />
    <Transition name="sidebar-scrim">
      <button
        v-if="frame.narrow && sidebar"
        type="button"
        class="weather-drawer-backdrop"
        :aria-label="t('weatherApp.hideLocations')"
        @click="closeDrawer"
      />
    </Transition>

    <aside
      v-if="sidebarMounted"
      :data-sidebar-motion="frame.narrow ? 'drawer' : 'reveal'"
      ref="locationsPanel"
      id="weather-app-locations"
      class="weather-app-sidebar"
      :aria-label="t('weatherApp.locations')"
      :inert="!sidebar || undefined"
    >
      <WeatherLocationPicker
        v-if="ready"
        ref="picker"
        mode="app"
        initial-query=""
        :language="language"
        :known-ids="knownIds"
        :limit-reached="preferences.locations.length >= MAX_WEATHER_LOCATIONS"
        :t="t"
        @select="addLocation"
        @validating="setValidationTarget"
        @search-active="searching = $event"
      />
      <TransitionGroup
        v-show="!searching"
        name="weather-city-order"
        tag="ul"
        class="weather-location-list meowv-os-scrollbar"
        :data-sorting="dragged != null ? '' : undefined"
      >
        <li key="automatic">
          <WeatherCityCard
            location=""
            :name="t('weatherApp.myLocation')"
            :language="language"
            :now="now"
            :unit="unit"
            :selected="query === ''"
            :enabled="active"
            :t="t"
            @click="selectLocation(null)"
            @contextmenu="showLocationMenu($event, { kind: 'auto' })"
            @keydown.context-menu="showLocationMenu($event, { kind: 'auto' })"
            @keydown.shift.f10="showLocationMenu($event, { kind: 'auto' })"
          />
        </li>
        <li
          key="widget-location"
          v-if="transient && (typeof transient === 'string' || !knownIds.has(transient.id))"
        >
          <WeatherCityCard
            :location="transient"
            :name="selectedName"
            :language="language"
            :now="now"
            :unit="unit"
            :selected="true"
            :enabled="active"
            :t="t"
            @click="frame.narrow && closeDrawer()"
            @contextmenu="showLocationMenu($event, { kind: 'transient' })"
            @keydown.context-menu="showLocationMenu($event, { kind: 'transient' })"
            @keydown.shift.f10="showLocationMenu($event, { kind: 'transient' })"
          />
        </li>
        <li
          v-for="(location, index) in preferences.locations"
          :key="location.id"
          :data-weather-location="location.id"
          :data-dragged="dragged === location.id ? '' : undefined"
          :style="cityDragStyle(index)"
          @pointerdown="beginDrag($event, location.id)"
          @pointermove="moveDrag"
          @pointerup="commitDrag"
          @pointercancel="cancelDrag"
          @lostpointercapture="cancelDrag"
        >
          <WeatherCityCard
            :location="location"
            :name="location.name"
            :language="language"
            :now="now"
            :unit="unit"
            :selected="typeof query !== 'string' && query.id === location.id"
            :enabled="active"
            :t="t"
            @click="clickSavedLocation($event, location.id)"
            @contextmenu="showLocationMenu($event, { kind: 'saved', id: location.id })"
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            @keydown="moveWithKeyboard($event, location.id)"
            @keydown.context-menu="showLocationMenu($event, { kind: 'saved', id: location.id })"
            @keydown.shift.f10="showLocationMenu($event, { kind: 'saved', id: location.id })"
          />
        </li>
      </TransitionGroup>
      <div
        class="weather-unit-choice weather-segmented"
        role="group"
        :aria-label="t('widget.weather.unit')"
      >
        <button
          v-for="value in units"
          :key="value"
          type="button"
          :aria-pressed="unit === value"
          :aria-label="unitLabel(value)"
          :disabled="!ready"
          @click="setUnit(value)"
        >
          °{{ value }}
        </button>
      </div>
    </aside>

    <div ref="dissolveLayer" class="weather-dissolve-layer" aria-hidden="true" />
    <div ref="dragLayer" class="weather-drag-layer" aria-hidden="true" inert />
    <main
      ref="main"
      class="weather-app-main meowv-os-scrollbar"
      :inert="frame.narrow && sidebar ? true : undefined"
    >
      <div class="weather-app-shell">
        <section class="weather-app-hero" aria-live="polite">
          <p v-if="reading" class="weather-hero-location">
            <UiIcon v-if="query === ''" name="current-location" :size="15" />
            {{
              query === ''
                ? automaticLabel
                : reading?.location
                  ? localTime(now, reading.location, intlLocale(language))
                  : ''
            }}
          </p>
          <h2>{{ reading ? reading.city || selectedName : t('weatherApp.forecast') }}</h2>
          <p v-if="reading && validationTarget" class="weather-app-status">
            {{ t('weatherApp.showingWhileChecking', { city: validationTarget.name }) }}
          </p>
          <template v-if="reading">
            <div class="weather-hero-temperature">{{ degrees(reading.temperature, unit) }}</div>
            <p class="weather-hero-condition">
              <WeatherIcon :name="readingIcon(reading)" :size="23" /> {{ reading.condition }}
            </p>
            <div class="weather-hero-range">
              <span v-if="high != null">{{
                t('widget.weather.highValue', { temperature: degrees(high, unit) })
              }}</span>
              <span v-if="low != null">{{
                t('widget.weather.lowValue', { temperature: degrees(low, unit) })
              }}</span>
            </div>
            <p v-if="reading.feelsLike != null" class="weather-hero-feels">
              {{ t('widget.weather.feelValue', { temperature: degrees(reading.feelsLike, unit) }) }}
            </p>
            <p v-if="trend" class="weather-hero-trend">{{ t(trend.key, trend.params) }}</p>
            <button v-if="!fresh" class="weather-retry" type="button" @click="refresh">
              {{ t('widget.weather.stale') }} ·
              {{
                t('widget.weather.updatedAt', {
                  time: localTime(reading.updatedAt, reading.location, intlLocale(language), true),
                })
              }}
            </button>
          </template>
          <template v-else>
            <p class="weather-app-status">
              {{
                state.status === 'error'
                  ? t('weatherApp.forecastError', { city: selectedName, reason: t(state.message) })
                  : ready
                    ? t('weatherApp.loadingForecast', { city: selectedName })
                    : t('common.loading')
              }}
            </p>
            <button
              v-if="state.status === 'error'"
              class="weather-retry"
              type="button"
              @click="refresh"
            >
              {{ t('common.retry') }}
            </button>
          </template>
        </section>
        <p v-if="saveFailed" class="weather-app-status" role="status">
          {{ t('weatherApp.saveFailed') }}
        </p>
        <div v-if="reading" class="weather-app-dashboard">
          <WeatherAppHourly
            :key="typeof query === 'string' ? query : query.id"
            :data="reading"
            :fresh="fresh"
            :now="now"
            :unit="unit"
            :language="language"
            :t="t"
          />
          <section class="weather-app-card weather-app-daily">
            <h3>
              {{
                days.length
                  ? t('widget.weather.daysCount', { count: days.length })
                  : t('widget.weather.daily')
              }}
            </h3>
            <WeatherDailyList
              dashboard
              :days="days"
              :today="dates"
              :current="fresh && sameDay ? reading.temperature : undefined"
              :unit="unit"
              :language="language"
              :t="t"
            />
          </section>
          <WeatherAppMetrics
            :data="reading"
            :now="now"
            :days="days"
            :today="today"
            :unit="unit"
            :language="language"
            :t="t"
          />
        </div>
      </div>
    </main>
    <Teleport to="body">
      <ContextMenu
        v-if="menu"
        :x="menu.x"
        :y="menu.y"
        :entries="menuEntries"
        :return-target="menu.trigger"
        :layer="1200"
        class="weather-location-menu"
        @select="pickMenu"
        @close="menu = undefined"
      />
    </Teleport>
  </div>
</template>
