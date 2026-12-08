<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { useAuthStore } from '@/features/account';
import { useDeviceStore } from '@/features/device';
import { usePreferencesStore } from '@/features/preferences';
import { BatteryIcon, ControlCenterIcon, MeowvLogo, UiIcon } from '@/shared/icons';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { restorePopupFocus } from '@/shared/windows/popupFocus';
import { showToast } from '@/shared/composables/useToast';
import MenuBarWifiIcon from './MenuBarWifiIcon.vue';
import { systemMenuEntries } from './systemMenu';
import { useMenuBarClock } from './useMenuBarClock';
import { useMenuBarMask } from './menuBarMask';
import './menu-bar.css';

import type { SystemPanel } from './systemPanel';
const props = defineProps<{
  appName?: string;
  foreground?: 'light' | 'dark' | 'adaptive';
  timeZone?: string;
  locked: boolean;
  hidden: boolean;
  blocked: boolean;
  dynamicWallpaper: boolean;
  wallpaperPaused: boolean;
  handleWidgetEscape?: () => boolean;
}>();
const emit = defineEmits<{
  inset: [height: number];
  open: [feature: string];
  lock: [];
  login: [];
  logout: [];
  toggleWallpaper: [];
  focusWidgets: [];
}>();

const settings = usePreferencesStore();
const auth = useAuthStore();
const device = useDeviceStore();
const t = settings.t;
const { date, time } = useMenuBarClock(
  () => props.timeZone,
  () => settings.language,
);
const root = ref<HTMLElement>();
const bar = ref<HTMLElement>();
const panel = ref<HTMLElement>();
const systemButton = ref<HTMLButtonElement>();
const networkButton = ref<HTMLButtonElement>();
const batteryButton = ref<HTMLButtonElement>();
const controlButton = ref<HTMLButtonElement>();
const clockButton = ref<HTMLButtonElement>();
const active = defineModel<SystemPanel | undefined>();
const anchor = ref({ left: 0, top: 0, right: 0 });
const buttons = {
  system: systemButton,
  network: networkButton,
  battery: batteryButton,
  'control-center': controlButton,
  'widget-center': clockButton,
};
const contrastMask = useMenuBarMask(bar, () => props.foreground === 'adaptive');
const contrastFilterId = useId();
const logoMask = `${import.meta.env.BASE_URL}branding/logo.svg`;
const unavailable = computed(() => props.locked || props.hidden || props.blocked);
let observer: ResizeObserver | undefined;

const systemEntries = computed(() => systemMenuEntries(t, auth.isAuthenticated));

function measureAnchor() {
  const trigger = active.value && buttons[active.value].value;
  if (!trigger) return;
  const { left, bottom, right } = trigger.getBoundingClientRect();
  anchor.value = { left, top: bottom + 5, right: Math.max(0, innerWidth - right) };
}

function measure() {
  if (bar.value) emit('inset', bar.value.offsetHeight);
  measureAnchor();
}

function close(restoreFocus = false) {
  if (!active.value) return;
  const trigger = buttons[active.value].value;
  active.value = undefined;
  if (restoreFocus && trigger) restorePopupFocus(trigger);
}

function openPanel(next: SystemPanel) {
  if (unavailable.value) return;
  if (active.value === next) {
    close(true);
    return;
  }
  active.value = next;
  measureAnchor();
  if (next !== 'system')
    void nextTick(() => {
      if (active.value !== next) return;
      if (next === 'widget-center') emit('focusWidgets');
      else panel.value?.focus({ preventScroll: true });
    });
}

async function openFeature(id: string) {
  close(true);
  await nextTick();
  emit('open', id);
}

function selectSystem(id: string) {
  if (id === 'lock' || id === 'login' || id === 'logout') {
    close(id === 'lock');
    if (id === 'lock') emit('lock');
    else if (id === 'login') emit('login');
    else emit('logout');
  } else void openFeature(id);
}

function onPointerDown(event: PointerEvent) {
  if (active.value === 'widget-center' || active.value === 'control-center') return;
  if (event.target instanceof Node && !root.value?.contains(event.target)) close();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing || !active.value) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (active.value === 'widget-center' && props.handleWidgetEscape?.()) return;
  close(true);
}

watch(unavailable, (value) => {
  if (value) close();
}, { flush: 'sync' });
watch(() => props.locked, device.setLocked);
watch(
  () => device.battery,
  (value) => {
    if (!value && active.value === 'battery') close();
  },
);

onMounted(() => {
  device.setLocked(props.locked);
  void device.start();
  measure();
  if (typeof ResizeObserver !== 'undefined' && bar.value) {
    observer = new ResizeObserver(measure);
    observer.observe(bar.value);
  }
  window.addEventListener('resize', measure);
  document.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('keydown', onKeydown, true);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  window.removeEventListener('resize', measure);
  document.removeEventListener('pointerdown', onPointerDown, true);
  window.removeEventListener('keydown', onKeydown, true);
  device.stop();
});

defineExpose({ close });

const networkStatus = computed(() =>
  t(device.network.online ? 'menuBar.online' : 'menuBar.offline'),
);
const networkIcon = computed(() => (device.network.online ? 'wifi' : 'wifi-off'));
const networkTypes = ['wifi', 'ethernet', 'cellular', 'bluetooth', 'wimax', 'other'];
const networkDetails = computed(() => {
  const { type, effectiveType, downlink, rtt, saveData } = device.network;
  const rows: [string, string | null][] = [
    ['networkType', type && t(`menuBar.network.${networkTypes.includes(type) ? type : 'unknown'}`)],
    [
      'networkQuality',
      effectiveType && ['slow-2g', '2g', '3g', '4g'].includes(effectiveType)
        ? t(`menuBar.quality.${effectiveType}`)
        : null,
    ],
    ['downlink', downlink === null ? null : `${downlink} Mbps`],
    ['latency', rtt === null ? null : `${rtt} ms`],
    ['saveData', saveData === null ? null : stateLabel(saveData)],
  ];
  return rows.filter(([, value]) => value !== null);
});

const batteryPercent = computed(() => Math.round((device.battery?.level ?? 0) * 100));
const batteryStatus = computed(() =>
  t(
    device.battery?.charging
      ? device.battery.level === 1
        ? 'menuBar.charged'
        : 'menuBar.charging'
      : 'menuBar.discharging',
  ),
);
const batteryTime = computed(() => {
  const battery = device.battery;
  const seconds = battery?.charging ? battery.chargingTime : battery?.dischargingTime;
  if (!seconds) return undefined;
  const total = Math.ceil(seconds / 60);
  const hours = Math.floor(total / 60);
  return t(hours ? 'menuBar.hoursMinutes' : 'menuBar.minutes', { hours, minutes: total % 60 });
});

const appearanceOptions = [
  { id: 'light', label: 'settings.appearance.light' },
  { id: 'dark', label: 'settings.appearance.dark' },
  { id: 'system', label: 'menuBar.auto' },
] as const;

function stateLabel(enabled: boolean) {
  return t(enabled ? 'menuBar.enabled' : 'menuBar.disabled');
}

async function savePreference(operation: Promise<boolean>) {
  try {
    if (await operation) return;
  } catch {
    // The preference store leaves the old value in place if local storage fails.
  }
  showToast(t('menuBar.preferenceFailed'), { kind: 'error' });
}
</script>

<template>
  <div
    ref="root"
    class="system-menu-layer"
    :class="{ 'system-menu-layer-hidden': locked || hidden, 'system-menu-layer-raised': active === 'widget-center' || active === 'control-center' }"
    :inert="unavailable ? true : undefined"
    data-system-menu-bar
    data-no-stage
    data-ignore-space-lock
    @contextmenu.prevent.stop
  >
    <div v-if="active === 'control-center'" class="system-control-backdrop" aria-hidden="true" @click.stop="close(true)" />
    <div
      ref="bar"
      class="system-menu-bar"
      role="group"
      :data-foreground="foreground"
      :data-adaptive-ink="contrastMask ? '' : undefined"
      :aria-label="t('menuBar.label')"
    >
      <div class="system-menu-start">
        <button
          ref="systemButton"
          class="system-status-button"
          type="button"
          :aria-label="t('menuBar.system')"
          aria-haspopup="menu"
          :aria-expanded="active === 'system'"
          @click="openPanel('system')"
          @keydown.down.prevent="openPanel('system')"
        >
          <MeowvLogo class="system-menu-mark" data-menu-glyph :data-menu-glyph-source="logoMask" />
        </button>
        <span v-if="appName" class="system-menu-app" data-menu-glyph data-menu-active-app>{{ appName }}</span>
      </div>
      <div class="system-menu-end">
        <button
          ref="networkButton"
          class="system-status-button"
          type="button"
          :aria-label="t('menuBar.network')"
          aria-haspopup="dialog"
          :aria-expanded="active === 'network'"
          @click="openPanel('network')"
        >
          <MenuBarWifiIcon
            class="system-menu-network-icon"
            :offline="!device.network.online"
            data-menu-glyph
          />
        </button>
        <button
          v-if="device.battery"
          ref="batteryButton"
          class="system-status-button system-status-battery"
          type="button"
          :aria-label="
            t('menuBar.batteryLabel', { percent: batteryPercent, status: batteryStatus })
          "
          aria-haspopup="dialog"
          :aria-expanded="active === 'battery'"
          @click="openPanel('battery')"
        >
          <BatteryIcon :level="device.battery.level" :charging="device.battery.charging" monochrome data-menu-glyph />
        </button>
        <button
          ref="controlButton"
          class="system-status-button"
          type="button"
          :aria-label="t('menuBar.controlCenter')"
          aria-haspopup="dialog"
          :aria-expanded="active === 'control-center'"
          @click="openPanel('control-center')"
        >
          <ControlCenterIcon class="system-menu-control-icon" data-menu-glyph />
        </button>
        <button
          ref="clockButton"
          class="system-status-button system-menu-clock"
          type="button"
          :aria-label="t('menuBar.clock', { date, time })"
          aria-haspopup="dialog"
          :aria-expanded="active === 'widget-center'"
          @click="openPanel('widget-center')"
        >
          <span class="system-menu-date" data-menu-glyph>{{ date }}</span><span data-menu-glyph>{{ time }}</span>
        </button>
      </div>
      <span v-if="contrastMask" class="system-menu-ink" aria-hidden="true"
        :style="{ '--menu-ink-filter': `url(#${contrastFilterId})`, '--menu-ink-mask': contrastMask.mask }" />
    </div>

    <svg v-if="contrastMask" class="system-menu-ink-filter" aria-hidden="true" width="0" height="0">
      <filter
        :id="contrastFilterId"
        x="0" y="0" :width="contrastMask.width" :height="contrastMask.height"
        filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"
      >
        <feGaussianBlur :stdDeviation="`${contrastMask.width / 5} ${contrastMask.height / 4}`" edgeMode="duplicate" result="soft" />
        <feColorMatrix in="soft" type="saturate" values="0" result="gray" />
        <!-- feTile needs a whole CSS pixel for the single-color sample. -->
        <feComponentTransfer
          in="gray" :x="contrastMask.sampleX" :y="contrastMask.sampleY"
          width="1" height="1" result="ink"
        >
          <feFuncR type="discrete" tableValues="1 0" />
          <feFuncG type="discrete" tableValues="1 0" />
          <feFuncB type="discrete" tableValues="1 0" />
        </feComponentTransfer>
        <feTile in="ink" x="0" y="0" :width="contrastMask.width" :height="contrastMask.height" />
      </filter>
    </svg>

    <ContextMenu
      v-if="active === 'system'"
      :entries="systemEntries"
      :anchor="systemButton"
      :return-target="systemButton"
      placement="left-start"
      :offset="6"
      :draggable="false"
      density="compact"
      :min-width="200"
      data-system-popover
      data-no-drag
      :aria-label="t('menuBar.system')"
      @select="selectSystem"
      @close="close()"
    />

    <Transition name="system-popover">
      <section
        v-if="active && active !== 'system' && active !== 'widget-center'"
        :key="active"
        ref="panel"
        tabindex="-1"
        class="system-popover context-menu-glass"
        role="dialog"
        :aria-label="t(active === 'control-center' ? 'menuBar.controlCenter' : `menuBar.${active}`)"
        :style="{ '--system-popover-anchor': `${anchor.right}px` }"
        data-system-popover
        :data-control-center="active === 'control-center' ? '' : undefined"
      >
        <template v-if="active === 'network'">
          <h2>{{ t('menuBar.network') }}</h2>
          <p class="system-network-status">
            <span
              class="system-network-dot"
              :class="{ 'system-network-online': device.network.online }"
            ></span>
            {{ networkStatus }}
          </p>
          <dl v-if="networkDetails.length" class="system-popover-details">
            <div v-for="[label, value] in networkDetails" :key="label">
              <dt>{{ t(`menuBar.${label}`) }}</dt>
              <dd>{{ value }}</dd>
            </div>
          </dl>
        </template>

        <template v-else-if="active === 'battery' && device.battery">
          <h2 class="system-popover-heading">
            {{ t('menuBar.battery') }} <span>{{ batteryPercent }}%</span>
          </h2>
          <dl class="system-popover-details">
            <div>
              <dt>{{ t('menuBar.power') }}</dt>
              <dd>{{ batteryStatus }}</dd>
            </div>
            <div v-if="batteryTime">
              <dt>{{ t(device.battery.charging ? 'menuBar.timeToFull' : 'menuBar.timeLeft') }}</dt>
              <dd>{{ batteryTime }}</dd>
            </div>
          </dl>
        </template>

        <template v-else-if="active === 'control-center'">
          <h2>{{ t('menuBar.controlCenter') }}</h2>
          <div class="system-control-grid">
            <button type="button" class="system-control-tile" @click="openPanel('network')">
              <UiIcon :name="networkIcon" :size="18" />
              <span
                >{{ t('menuBar.network') }}<small>{{ networkStatus }}</small></span
              >
            </button>
            <button
              v-if="device.battery"
              type="button"
              class="system-control-tile"
              @click="openPanel('battery')"
            >
              <BatteryIcon
                class="system-control-battery"
                :level="device.battery.level"
                :charging="device.battery.charging"
                :show-percentage="false"
              />
              <span
                >{{ t('menuBar.battery') }}<small>{{ batteryPercent }}%</small></span
              >
            </button>
            <div class="system-appearance">
              <h3>{{ t('menuBar.appearance') }}</h3>
              <div
                class="system-appearance-options"
                role="group"
                :aria-label="t('menuBar.appearance')"
              >
                <button
                  v-for="{ id, label } in appearanceOptions"
                  :key="id"
                  type="button"
                  :aria-pressed="settings.appearance === id"
                  @click="savePreference(settings.setAppearance(id))"
                >
                  {{ t(label) }}
                </button>
              </div>
            </div>
            <button
              type="button"
              class="system-control-tile"
              :aria-pressed="settings.stageManager"
              @click="savePreference(settings.setStageManager(!settings.stageManager))"
            >
              <UiIcon name="layout-sidebar" :size="18" />
              <span
                >{{ t('menuBar.stage')
                }}<small>{{ stateLabel(settings.stageManager) }}</small></span
              >
            </button>
            <button
              v-if="dynamicWallpaper"
              type="button"
              class="system-control-tile"
              :aria-pressed="!wallpaperPaused"
              @click="emit('toggleWallpaper')"
            >
              <UiIcon name="image" :size="18" />
              <span
                >{{ t('menuBar.wallpaper')
                }}<small>{{
                  t(wallpaperPaused ? 'menuBar.paused' : 'menuBar.playing')
                }}</small></span
              >
            </button>
            <button
              v-if="device.wakeLockSupported"
              type="button"
              class="system-control-tile"
              :aria-pressed="device.wakeLockActive"
              :disabled="device.wakeLockPending"
              @click="device.toggleWakeLock"
            >
              <UiIcon name="screen-wake-lock" :size="18" />
              <span
                >{{ t('menuBar.wakeLock')
                }}<small>{{ stateLabel(device.wakeLockActive) }}</small></span
              >
            </button>
            <button
              v-if="device.fullscreenSupported"
              type="button"
              class="system-control-tile"
              :aria-pressed="device.fullscreen"
              @click="device.toggleFullscreen"
            >
              <UiIcon :name="device.fullscreen ? 'fullscreen-exit' : 'fullscreen'" :size="18" />
              <span
                >{{ t('menuBar.fullscreen')
                }}<small>{{ stateLabel(device.fullscreen) }}</small></span
              >
            </button>
          </div>
          <p v-if="device.error" class="system-control-error" role="status">
            {{ t(`menuBar.${device.error}`) }}
          </p>
          <button type="button" class="system-control-settings" @click="openFeature('settings')">
            {{ t('menuBar.settings') }}
          </button>
        </template>
      </section>
    </Transition>
  </div>
</template>
