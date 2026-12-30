<script setup lang="ts">
import type { FileActions } from '@/contracts/files';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { useAuthStore } from '@/features/account';
import { useDeviceStore } from '@/features/device';
import { usePreferencesStore } from '@/features/preferences';
import { ControlCenterIcon, MeowvLogo, UiIcon } from '@/shared/icons';
import {
  ControlDetail,
  ControlGlyph,
  getControlDefinition,
  useControlCenterStore,
  type ControlDefinition,
  type ControlRuntime,
} from '@/features/control-center';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import type { WindowCommandTarget } from '@/shared/windows/commands';
import AppCommandMenus from './AppCommandMenus.vue';
import { useRecentFileMenu } from './recentFileMenu';
import { restorePopupFocus } from '@/shared/windows/popupFocus';
import { systemMenuEntries } from './systemMenu';
import { useMenuBarClock } from './useMenuBarClock';
import { useMenuBarMask } from './menuBarMask';
import { useMenuBarPinReorder } from './useMenuBarPinReorder';
import './menu-bar.css';

import type { SystemPanel } from './systemPanel';
const props = defineProps<{
  appName?: string;
  appCommands?: WindowCommandTarget;
  files: FileActions;
  filesDisabled: boolean;
  chatUnread?: number;
  layoutSyncDeferred?: boolean;
  inkPoster?: { url: string; fit: 'cover' | 'contain' | 'fill' | 'none'; brightness: number };
  foreground?: 'light' | 'dark' | 'adaptive';
  timeZone?: string;
  locked: boolean;
  hidden: boolean;
  blocked: boolean;
  controlRuntime: ControlRuntime;
  editingControls: boolean;
  handleControlEscape?: () => boolean;
  suppressControlClick?: (event: MouseEvent) => boolean;
  handleWidgetEscape?: () => boolean;
}>();
const emit = defineEmits<{
  inset: [height: number];
  open: [feature: string];
  lock: [];
  guide: [];
  login: [];
  chat: [];
  logout: [trigger?: HTMLButtonElement];
  pinPointer: [event: PointerEvent, id: string];
  focusWidgets: [];
  reviewLayout: [];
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
const fileButton = ref<HTMLButtonElement>();
const filePopup = ref<InstanceType<typeof ContextMenu>>();
let fileMenuEpoch = 0;
const recent = useRecentFileMenu(() => props.files.recentFiles, t);
const pinButtons = new Map<string, HTMLButtonElement>();
const controlButton = ref<HTMLButtonElement>();
const clockButton = ref<HTMLButtonElement>();
const active = defineModel<SystemPanel | undefined>();
const appMenuOpen = ref(false);
const anchor = ref({ left: 0, top: 0, right: 0 });
const buttons = {
  system: systemButton,
  files: fileButton,
  'control-center': controlButton,
  'widget-center': clockButton,
};
const controls = useControlCenterStore();
const pinZone = ref<HTMLElement>();
const pinReorder = useMenuBarPinReorder(pinZone, bar);
const pinnedControls = computed(() =>
  controls.menuBar.flatMap((id) => {
    const definition = getControlDefinition(id);
    return definition && (props.editingControls || props.controlRuntime.available(definition))
      ? [definition]
      : [];
  }),
);
const activeControl = computed(() => active.value && getControlDefinition(active.value));
function triggerFor(panel: SystemPanel) {
  return panel in buttons ? buttons[panel as keyof typeof buttons].value : pinButtons.get(panel);
}
function rememberPin(id: string, element: unknown) {
  if (element instanceof HTMLButtonElement) pinButtons.set(id, element);
  else pinButtons.delete(id);
}
const contrastMask = useMenuBarMask(bar, () => props.foreground === 'adaptive');
const contrastFilterId = useId();
const logoMask = `${import.meta.env.BASE_URL}assets/branding/logo.svg`;
const unavailable = computed(() => props.locked || props.hidden || props.blocked);
let observer: ResizeObserver | undefined;

const systemEntries = computed(() => systemMenuEntries(t, auth.isAuthenticated));
const fileEntries = computed<MenuEntry[]>(() => [
  { id: 'pick', label: t('files.pick'), icon: 'folder-open' },
  recent.entry.value,
]);
const leftMenu = computed(() => active.value === 'system' || active.value === 'files');

function switchMenu(next: 'system' | 'files', event?: PointerEvent) {
  if (event && event.pointerType !== 'mouse') return;
  if (leftMenu.value && active.value !== next) openPanel(next);
}

function measureAnchor() {
  const trigger = active.value && triggerFor(active.value);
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
  const trigger = triggerFor(active.value);
  active.value = undefined;
  if (restoreFocus && trigger) restorePopupFocus(trigger);
}

function openPanel(next: SystemPanel) {
  if (unavailable.value || (next === 'files' && (props.appName || props.filesDisabled))) return;
  if (active.value === next) {
    close(true);
    return;
  }
  active.value = next;
  measureAnchor();
  if (next !== 'system' && next !== 'files')
    void nextTick(() => {
      if (active.value !== next) return;
      if (next === 'widget-center') emit('focusWidgets');
      else if (next !== 'control-center') panel.value?.focus({ preventScroll: true });
    });
}

async function openFeature(id: string) {
  close(true);
  await nextTick();
  emit('open', id);
}

function selectSystem(id: string) {
  if (active.value === 'files') {
    if (recent.handles(id)) {
      const epoch = fileMenuEpoch;
      const current = () =>
        epoch === fileMenuEpoch && active.value === 'files' && !props.appName && !unavailable.value;
      void recent.choose(
        id,
        current,
        (key) => {
          void nextTick(() => {
            if (current()) filePopup.value?.focusItem(key);
          });
        },
        () => close(true),
      );
      return;
    }
    close(true);
    if (id === 'pick') void props.files.pick();
    return;
  }
  if (id === 'starter-guide') {
    close(true);
    emit('guide');
    return;
  }
  if (id === 'lock' || id === 'login' || id === 'logout') {
    close(id === 'lock');
    if (id === 'lock') emit('lock');
    else if (id === 'login') emit('login');
    else emit('logout', systemButton.value);
  } else void openFeature(id);
}

function onPointerDown(event: PointerEvent) {
  if (active.value === 'widget-center' || active.value === 'control-center') return;
  if (event.target instanceof Node && !root.value?.contains(event.target)) close();
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || !active.value) return;
  const fileLayer = active.value === 'files' && filePopup.value?.focusLayer();
  if (
    fileLayer &&
    (event.key === 'Escape' ||
      event.key === 'ArrowRight' ||
      (event.key === 'ArrowLeft' && fileLayer === 'submenu'))
  )
    return;
  if (
    !props.appName &&
    leftMenu.value &&
    (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
  ) {
    event.preventDefault();
    event.stopImmediatePropagation();
    switchMenu(active.value === 'files' ? 'system' : 'files');
    return;
  }
  if (event.key !== 'Escape') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (active.value === 'widget-center' && props.handleWidgetEscape?.()) return;
  if (active.value === 'control-center' && props.handleControlEscape?.()) return;
  close(true);
}

watch(
  active,
  (value) => {
    fileMenuEpoch++;
    if (value === 'files') void recent.refresh();
  },
  { flush: 'sync' },
);
watch(
  () => props.appName,
  (name) => {
    if (name && active.value === 'files') close();
  },
  { flush: 'sync' },
);
watch(
  unavailable,
  (value) => {
    if (value) close();
  },
  { flush: 'sync' },
);
watch(() => props.locked, device.setLocked);
watch(pinnedControls, (definitions) => {
  if (activeControl.value && !definitions.includes(activeControl.value)) close();
  else void nextTick(measureAnchor);
});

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
  pinReorder.cleanup();
  device.stop();
});

defineExpose({ close });

function pinLabel(definition: ControlDefinition) {
  const status = props.controlRuntime.state(definition).subtitle;
  return [t(definition.title), status].filter(Boolean).join(' · ');
}

function onPinPointerDown(event: PointerEvent, id: string) {
  pinReorder.begin(event, id);
  if (props.editingControls && !event.metaKey) emit('pinPointer', event, id);
}

function clickPin(event: MouseEvent, definition: ControlDefinition) {
  if (
    pinReorder.suppressClick(event) ||
    props.suppressControlClick?.(event) ||
    props.editingControls
  )
    return;
  if (definition.kind === 'status' || definition.kind === 'selector')
    openPanel(definition.id as 'network' | 'battery' | 'appearance');
  else void props.controlRuntime.execute(definition);
}

function movePin(event: KeyboardEvent, id: string) {
  if (!props.editingControls || !event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key))
    return;
  const pins = controls.menuBar;
  const index = pins.indexOf(id);
  const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
  if (next < 0 || next >= pins.length) return;
  event.preventDefault();
  controls.pin(id, pins[next < index ? next : next + 1]);
  void nextTick(() => restorePopupFocus(pinButtons.get(id)));
}

function unpin(id: string) {
  controls.unpin(id);
  restorePopupFocus(controlButton.value);
}
</script>

<template>
  <div
    ref="root"
    class="system-menu-layer"
    :class="{
      'system-menu-layer-hidden': locked || hidden,
      'system-menu-layer-raised':
        active === 'widget-center' || active === 'control-center' || appMenuOpen,
    }"
    :inert="unavailable ? true : undefined"
    data-system-menu-bar
    data-no-stage
    data-ignore-space-lock
    @contextmenu.prevent.stop
  >
    <div
      ref="bar"
      class="system-menu-bar"
      role="group"
      :data-foreground="
        inkPoster && foreground === 'adaptive' && !contrastMask ? 'light' : foreground
      "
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
          @pointerenter="switchMenu('system', $event)"
          @click="openPanel('system')"
          @keydown.down.prevent="openPanel('system')"
        >
          <MeowvLogo class="system-menu-mark" data-menu-glyph :data-menu-glyph-source="logoMask" />
        </button>
        <span v-if="appName" class="system-menu-app" data-menu-glyph data-menu-active-app>{{
          appName
        }}</span>
        <AppCommandMenus
          v-if="appName && appCommands"
          :name="appName"
          :target="appCommands"
          :t="t"
          :blocked="unavailable"
          :dismiss="!!active"
          @opening="close()"
          @open-change="appMenuOpen = $event"
        />
        <button
          v-if="!appName"
          ref="fileButton"
          class="system-status-button system-file-button"
          type="button"
          data-file-menu
          aria-haspopup="menu"
          :aria-expanded="active === 'files'"
          :disabled="filesDisabled"
          @pointerenter="switchMenu('files', $event)"
          @click="openPanel('files')"
          @keydown.down.prevent="openPanel('files')"
        >
          <span data-menu-glyph>{{ t('files.menu') }}</span>
        </button>
      </div>
      <div class="system-menu-end">
        <button
          v-if="layoutSyncDeferred"
          class="system-status-button"
          type="button"
          :aria-label="t('sync.reviewAction')"
          :title="t('sync.reopen')"
          aria-haspopup="dialog"
          data-layout-conflict-reopen
          @click="
            close();
            emit('reviewLayout');
          "
        >
          <UiIcon name="warning" :size="16" data-menu-glyph />
          <span class="hidden whitespace-nowrap sm:inline" data-menu-glyph>{{
            t('sync.reopen')
          }}</span>
        </button>
        <button
          v-if="chatUnread && !locked"
          class="system-status-button system-chat"
          type="button"
          :aria-label="t('chat.unread', { count: chatUnread })"
          @click="
            close();
            emit('chat');
          "
        >
          <UiIcon name="messages" :size="16" data-menu-glyph />
          <span data-menu-glyph>{{ chatUnread > 99 ? '99+' : chatUnread }}</span>
        </button>
        <div
          ref="pinZone"
          class="system-menu-pins"
          :class="{ 'system-menu-pins-editing': editingControls }"
          :data-control-pin-zone="editingControls ? '' : undefined"
          :aria-label="editingControls ? t('controlCenter.pinZone') : undefined"
          role="group"
          @scroll.passive="measureAnchor"
        >
          <div
            v-for="definition in pinnedControls"
            :key="definition.id"
            class="system-menu-pin"
            :data-control-pin="definition.id"
          >
            <button
              :ref="(element) => rememberPin(definition.id, element)"
              type="button"
              class="system-status-button"
              :class="{
                'system-status-battery': definition.id === 'battery',
                'system-pin-unavailable': !controlRuntime.available(definition),
              }"
              :title="pinLabel(definition)"
              :aria-label="pinLabel(definition)"
              :aria-haspopup="
                !editingControls && (definition.kind === 'status' || definition.kind === 'selector')
                  ? 'dialog'
                  : undefined
              "
              :aria-expanded="
                !editingControls && (definition.kind === 'status' || definition.kind === 'selector')
                  ? active === definition.id
                  : undefined
              "
              :aria-pressed="
                !editingControls && definition.kind === 'toggle'
                  ? !!controlRuntime.state(definition).active
                  : undefined
              "
              :disabled="!editingControls && controlRuntime.busy(definition)"
              @pointerdown="onPinPointerDown($event, definition.id)"
              @click="clickPin($event, definition)"
              @keydown="movePin($event, definition.id)"
            >
              <ControlGlyph
                :definition="definition"
                :runtime="controlRuntime"
                menu-bar
                data-menu-glyph
              />
            </button>
            <button
              v-if="editingControls"
              type="button"
              class="system-pin-remove"
              :aria-label="t('controlCenter.unpin', { name: t(definition.title) })"
              @click="unpin(definition.id)"
            >
              <UiIcon name="remove" :size="10" />
            </button>
            <span
              v-if="pinReorder.removingId.value === definition.id"
              class="system-pin-remove-hint meowv-os-glass-surface"
              >{{ t('menuBar.unpinHint') }}</span
            >
          </div>
        </div>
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
          <span class="system-menu-date" data-menu-glyph>{{ date }}</span><span data-menu-glyph>{{
            time
          }}</span>
        </button>
      </div>
      <span
        v-if="contrastMask"
        class="system-menu-ink"
        aria-hidden="true"
        :style="{
          '--menu-ink-filter': `url(#${contrastFilterId})`,
          '--menu-ink-mask': contrastMask.mask,
        }"
      >
        <img
          v-if="inkPoster"
          :src="inkPoster.url"
          alt=""
          referrerpolicy="no-referrer"
          :style="{ objectFit: inkPoster.fit, filter: 'brightness(' + inkPoster.brightness + '%)' }"
        />
      </span>
    </div>

    <svg v-if="contrastMask" class="system-menu-ink-filter" aria-hidden="true" width="0" height="0">
      <filter
        :id="contrastFilterId"
        x="0"
        y="0"
        :width="contrastMask.width"
        :height="contrastMask.height"
        filterUnits="userSpaceOnUse"
        color-interpolation-filters="sRGB"
      >
        <feGaussianBlur
          :stdDeviation="`${Math.min(60, contrastMask.width / 8)} ${contrastMask.height / 4}`"
          edgeMode="duplicate"
          result="soft"
        />
        <!-- Average the two occupied ends into one shade for the entire bar. -->
        <feOffset in="soft" :dx="contrastMask.sampleOffset" result="start" />
        <feOffset in="soft" :dx="-contrastMask.sampleOffset" result="end" />
        <feComposite
          in="start"
          in2="end"
          operator="arithmetic"
          k2="0.5"
          k3="0.5"
          result="average"
        />
        <feColorMatrix in="average" type="saturate" values="0" result="gray" />
        <!-- feTile needs a whole CSS pixel for the single-color sample. -->
        <feComponentTransfer
          in="gray"
          :x="contrastMask.sampleX"
          :y="contrastMask.sampleY"
          width="1"
          height="1"
          result="ink"
        >
          <feFuncR type="discrete" tableValues="1 0" />
          <feFuncG type="discrete" tableValues="1 0" />
          <feFuncB type="discrete" tableValues="1 0" />
        </feComponentTransfer>
        <feTile in="ink" x="0" y="0" :width="contrastMask.width" :height="contrastMask.height" />
      </filter>
    </svg>

    <ContextMenu
      v-if="leftMenu"
      ref="filePopup"
      :key="active"
      :entries="active === 'files' ? fileEntries : systemEntries"
      :anchor="active === 'files' ? fileButton : systemButton"
      :return-target="active === 'files' ? fileButton : systemButton"
      placement="left-start"
      :offset="6"
      :draggable="false"
      density="compact"
      :min-width="200"
      data-system-popover
      data-no-drag
      :aria-label="t(active === 'files' ? 'files.menu' : 'menuBar.system')"
      @select="selectSystem"
      @action="selectSystem"
      @close="close()"
    />

    <Transition name="system-popover">
      <section
        v-if="activeControl"
        :key="activeControl.id"
        ref="panel"
        tabindex="-1"
        class="system-popover context-menu-glass liquid-lite"
        role="dialog"
        :aria-label="t(activeControl.title)"
        :style="{ '--system-popover-anchor': `${anchor.right}px` }"
        data-system-popover
      >
        <ControlDetail :definition="activeControl" :runtime="controlRuntime" />
      </section>
    </Transition>
  </div>
</template>
