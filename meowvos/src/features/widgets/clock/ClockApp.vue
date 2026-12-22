<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  watchEffect,
} from 'vue';
import { showToast } from '@/shared/composables/useToast';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import MeowvOSModal from '@/shared/ui/MeowvOSModal.vue';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import type { WidgetDetailProps, WidgetDetailEvents } from '../contract';
import LocalClock from './components/LocalClock.vue';
import WorldClockList from './components/WorldClockList.vue';
import WorldClockPicker from './components/WorldClockPicker.vue';
import { createClockAppState, type ClockAppState } from './clockAppState';
import { useWorldClock } from './composables/useWorldClock';
import {
  MAX_WORLD_CLOCK_CITIES,
  useWorldClockPreferences,
} from './composables/useWorldClockPreferences';
import type { ClockCity, WorldClockReading } from './types';
import { useClockNow } from './useClockNow';

const props = defineProps<WidgetDetailProps & { detailState?: ClockAppState }>();
const emit = defineEmits<WidgetDetailEvents>();
const state = props.detailState ?? createClockAppState();
const root = ref<HTMLElement>();
// 系统菜单与弹窗按视口定位，不能放进有 transform 和裁剪的窗口内容区。
const overlayHost = shallowRef<HTMLElement>();
const narrow = ref(false);
const tick = useClockNow(() => false);
const now = shallowRef(tick.value);
const { entries, ready, saveFailed, full, addCity, removeCity, moveCity, shiftCity } =
  useWorldClockPreferences();
watchEffect(() => {
  state.canAddCity = ready.value && entries.value.length > 0;
});
const { local, readings } = useWorldClock({
  entries: () => entries.value,
  now: () => now.value,
  language: () => props.language,
  timeZone: () => props.timeZone,
  t: props.t,
});
// 只记录选中的城市，不缓存读数，表盘与列表始终共用同一次时钟更新。
const selectedId = ref<string>();
const selected = computed(() => readings.value.find((city) => city.id === selectedId.value));
watch(entries, (cities) => {
  if (!cities.some((city) => city.id === selectedId.value)) selectedId.value = undefined;
});
function selectCity(id: string): void {
  selectedId.value = selectedId.value === id ? undefined : id;
  if (narrow.value) state.sidebarOpen = false;
}
const canAdd = computed(() => props.host.canAddWidget());
const addLabel = computed(() =>
  props.t(canAdd.value ? 'desktop.addAppShortcut' : 'clockApp.desktopFull'),
);
function addToDesktop(city?: WorldClockReading): void {
  if (!canAdd.value) return;
  emit('add-widget', 'clock', 'medium', { widgetType: 'clock', timezone: city?.timezone ?? '' });
  showToast(props.t('clockApp.desktopAdded', { city: city?.city ?? props.t('clockApp.local') }), {
    kind: 'success',
    key: 'clock-added',
  });
}
const pickerMinute = computed(() => Math.floor(now.value.getTime() / 60000));
const pickerTime = computed(() => new Date(pickerMinute.value * 60000));
const addedZones = computed(() => new Set(entries.value.map(({ timezone }) => timezone)));
let observer: ResizeObserver | undefined;

// 最小化时冻结渲染用的时间：定时器仍在共享时间源里走，恢复后立即对齐。
watch([tick, () => props.minimized], ([value, minimized]) => {
  if (!minimized) now.value = value;
  else {
    menu.value = undefined;
    closePicker();
  }
});

const menu = shallowRef<{
  id: string;
  x: number;
  y: number;
  trigger: HTMLElement;
}>();
const menuEntries = computed<MenuEntry[]>(() => [
  { id: 'desktop', label: addLabel.value, icon: 'widget-add', disabled: !canAdd.value },
  {
    id: 'remove',
    label: props.t('clockApp.removeCity'),
    icon: 'delete',
    danger: true,
    divider: true,
  },
]);

watch(
  () => state.sidebarOpen,
  () => {
    menu.value = undefined;
  },
);
function measure(): void {
  narrow.value = (root.value?.clientWidth ?? 900) < 640;
}

function openPicker(): void {
  menu.value = undefined;
  state.pickerOpen = true;
}

function closePicker(): void {
  state.pickerOpen = false;
}

function openMenu(id: string, event: MouseEvent | KeyboardEvent): void {
  const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  const point =
    event instanceof MouseEvent && (event.clientX || event.clientY)
      ? { x: event.clientX, y: event.clientY }
      : { x: rect.left + 14, y: rect.top + rect.height / 2 };
  menu.value = { id, trigger, ...point };
}

function focusCard(id: string): void {
  const card = root.value?.querySelector<HTMLElement>(`[data-clock-city="${id}"]`);
  card?.querySelector<HTMLElement>('.city-select')?.focus({ preventScroll: true });
}

function pickMenu(action: string): void {
  const current = menu.value;
  menu.value = undefined;
  if (!current) return;
  if (action === 'desktop') {
    const city = readings.value.find((city) => city.id === current.id);
    if (city) addToDesktop(city);
    return;
  }
  if (action !== 'remove') return;
  const index = readings.value.findIndex((city) => city.id === current.id);
  const next = readings.value[index + 1] ?? readings.value[index - 1];
  removeCity(current.id);
  void nextTick(() => {
    if (next) focusCard(next.id);
    else root.value?.querySelector<HTMLElement>('.world-clock-empty-add')?.focus();
  });
}

function addClockCity(city: ClockCity): void {
  addCity(city);
}

onMounted(() => {
  overlayHost.value = root.value?.closest<HTMLElement>('[data-window-host]') ?? document.body;
  measure();
  if (root.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure);
    observer.observe(root.value);
  }
});

onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div
    ref="root"
    :data-expanded="state.sidebarOpen"
    class="clock-app"
    :data-layout="narrow ? 'stacked' : 'split'"
  >
    <div
      class="clock-app-track"
      :data-sidebar-motion="narrow ? undefined : 'inline'"
      :inert="!state.sidebarOpen || undefined"
      :style="{ visibility: state.sidebarOpen ? undefined : 'hidden' }"
    >
      <section id="clock-app-cities" class="clock-app-world" :aria-label="t('clockApp.world')">
        <header class="clock-app-world-head">
          <h2 class="clock-app-world-title">{{ t('clockApp.world') }}</h2>
        </header>
        <p v-if="saveFailed" class="clock-app-warning" role="status">
          {{ t('clockApp.saveFailed') }}
        </p>
        <WorldClockList
          v-if="ready"
          :readings="readings"
          :selected-id="selectedId"
          @select="selectCity"
          :t="t"
          @menu="openMenu"
          @move="moveCity"
          @shift="shiftCity"
          @add="openPicker"
        />
      </section>
    </div>
    <section class="clock-app-local" :aria-label="selected?.city ?? t('clockApp.local')">
      <LocalClock :reading="selected ?? local" :stacked="narrow && state.sidebarOpen" :t="t" />
    </section>

    <Teleport v-if="overlayHost" :to="overlayHost">
      <MeowvOSModal
        v-if="state.pickerOpen"
        :title="t('clockApp.addCity')"
        :close-label="t('common.close')"
        :max-width="520"
        :maximizable="false"
        class="clock-picker-modal pointer-events-auto"
        max-height="calc(100dvh - 32px)"
        @close="closePicker"
      >
        <WorldClockPicker
          :t="t"
          :language="language"
          :now="pickerTime"
          :added-zones="addedZones"
          :at-limit="full"
          :limit="MAX_WORLD_CLOCK_CITIES"
          @add="addClockCity"
        />
      </MeowvOSModal>

      <ContextMenu
        v-if="menu"
        :x="menu.x"
        :y="menu.y"
        :entries="menuEntries"
        :return-target="menu.trigger"
        @select="pickMenu"
        @close="menu = undefined"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.clock-picker-modal :deep(.meowv-os-modal-panel) {
  height: min(620px, calc(100dvh - 64px));
}

.clock-app {
  --clock-face: light-dark(#f8f8fa, #292d35);
  --clock-number: light-dark(#202124, #f5f5f7);
  --clock-hour-tick: light-dark(#555860, #d1d5db);
  --clock-minute-tick: light-dark(#aeb2ba, #666d79);
  --clock-hand: light-dark(#24262b, #f5f5f7);
  --clock-second-hand: var(--meowv-os-accent);
  --clock-secondary: light-dark(#636873, #b0b5bf);
  --clock-border: light-dark(#0000000a, #ffffff0a);
  display: flex;
  height: 100%;
  min-height: 0;
  padding: 4px var(--desktop-window-padding, 16px) var(--desktop-window-padding, 16px);
  color: var(--text);
}

.clock-app-track {
  --panel-width: clamp(284px, 34%, 344px);
  display: grid;
  flex: none;
  width: var(--panel-width);
  min-height: 0;
  grid-template-rows: minmax(0, 1fr);
}
.clock-app-local {
  flex: 1;
  display: flex;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  padding: 8px 0 8px 14px;
}

.clock-app-world {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: 8px;
  padding: 6px 14px 0 0;
}

.clock-app-world-head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-inline: 2px;
}

.clock-app-world-title {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--text-micro-size);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.clock-app-warning {
  flex: none;
  margin: 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--meowv-os-danger-bg);
  color: var(--meowv-os-danger);
  font-size: 11.5px;
}

.clock-app[data-layout='stacked'] {
  flex-direction: column;
  overflow: hidden auto;
  padding: 4px 12px 16px;
  overscroll-behavior: contain;
}

.clock-app[data-layout='stacked'] .clock-app-track {
  width: 100%;
  grid-template-rows: 1fr;
  transition:
    grid-template-rows var(--app-panel-duration) var(--ease-out),
    visibility var(--app-panel-duration);
}
.clock-app[data-layout='stacked'] .clock-app-track[inert] {
  grid-template-rows: 0fr;
  visibility: hidden;
}
.clock-app[data-layout='stacked'][data-expanded='true'] .clock-app-local {
  flex: none;
}
.clock-app[data-layout='stacked'] .clock-app-local {
  padding: 4px 0 12px;
}

.clock-app[data-layout='stacked'] .clock-app-world {
  padding: 0;
  overflow: clip;
}

.clock-app[data-layout='stacked'] :deep(.world-clock-list-host) {
  overflow: visible;
}
</style>
