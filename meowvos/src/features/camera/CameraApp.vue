<script setup lang="ts">
import { useSidebarPresence } from '@/shared/ui/desktop-window/sidebarPresence';
import { defaultT } from '@/i18n';
import {
  ref,
  computed,
  nextTick,
  watch,
  watchEffect,
  onMounted,
  onBeforeUnmount,
  useId,
} from 'vue';
import { useAuthStore } from '@/features/account';
import { ApiError, meowvOSApi } from '@/core/api';
import type { CameraDevice, CameraDirection } from '@/core/api/types';
import { cameraChrome } from './chrome';
import { labels, message, playback, type Phase, type PlaybackTransport } from './playback';
import { UiIcon } from '@/shared/icons';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { useWindowCommands, windowCommandButton } from '@/shared/windows/commands';
const props = defineProps<{
  visible: boolean;
  isForeground?: () => boolean;
  login: () => void;
}>();
const auth = useAuthStore(),
  video = ref<HTMLVideoElement>(),
  screen = ref<HTMLElement>();
const fullscreenButton = ref<HTMLButtonElement>();
const deviceToggle = ref<HTMLButtonElement>();
const drawerClose = ref<HTMLButtonElement>();
const devicePanel = ref<HTMLElement>();
const ptzToggle = ref<HTMLButtonElement>();
const ptzPanel = ref<HTMLElement>();
let resize: ResizeObserver | undefined;
let frame: HTMLElement | null | undefined;
const ptzId = useId();
const devicesId = useId();
const nativeFullscreen = ref(false);
const fullDevicesOpen = ref(false);
const compactDevicesOpen = ref(false);
const narrow = ref(false);
const ptzOpened = ref(false);
const hasPlayed = ref(false);
const drawer = computed(() => nativeFullscreen.value || narrow.value);
const drawerOpen = computed(() =>
  nativeFullscreen.value ? fullDevicesOpen.value : narrow.value && compactDevicesOpen.value,
);
let fullscreenPending = false;
const devices = ref<CameraDevice[]>([]),
  selected = ref<CameraDevice>(),
  phase = ref<Phase>('idle');
const transport = ref<PlaybackTransport>();
type Notice = { kind: 'checking' | 'locked' | 'expired' | 'empty' | 'error'; text: string };
const notice = ref<Notice>(),
  problem = ref(''),
  fullscreenProblem = ref(''),
  muted = ref(true),
  audio = ref(false),
  ptz = ref(true),
  collapsed = ref(false);
const devicesVisible = computed(() => (drawer.value ? drawerOpen.value : !collapsed.value));
const sidebarMounted = useSidebarPresence(devicesVisible, devicePanel);
const directions: Record<CameraDirection, string> = {
  left: defaultT('camera.left'),
  up: defaultT('camera.up'),
  down: defaultT('camera.down'),
  right: defaultT('camera.right'),
};
const directionIcons = {
  left: 'chevron-left',
  up: 'chevron-up',
  down: 'chevron-down',
  right: 'chevron-right',
} as const;
const deviceLabel = computed(() =>
  defaultT(devicesVisible.value ? 'camera.hideDevices' : 'camera.showDevices'),
);
const fullLabel = computed(() =>
  defaultT(nativeFullscreen.value ? 'camera.exitFullscreen' : 'camera.fullscreen'),
);
const statusLabel = computed(() => {
  if (phase.value === 'error' && !hasPlayed.value) return defaultT('camera.previewFailed');
  if (phase.value === 'playing' && transport.value)
    return defaultT(
      transport.value === 'webrtc' ? 'camera.realtimePlayback' : 'camera.compatiblePlayback',
    );
  return labels[phase.value];
});
const page = ref(!document.hidden);
const refreshing = ref(false);
let request: AbortController | undefined,
  listRequest: AbortController | undefined,
  stream: ReturnType<typeof playback> | undefined;
const active = computed(() => props.visible && page.value);
const running = computed(() => !['idle', 'error'].includes(phase.value));
const DEVICE_COMMAND = 'view.toggle-devices';
const deviceTitle = computed(() => selected.value?.displayName || defaultT('camera.title'));
const hasCommandHost = useWindowCommands(
  () =>
    active.value &&
    auth.isVerified &&
    !!auth.userId &&
    !notice.value &&
    devices.value.length > 0 &&
    !nativeFullscreen.value
      ? [
          {
            id: DEVICE_COMMAND,
            section: 'view',
            label: deviceLabel.value,
            icon: 'layout-sidebar',
            expanded: devicesVisible.value,
            controls: devicesVisible.value ? devicesId : undefined,
            placement: 'leading',
            invoke: toggleDevices,
          },
        ]
      : [],
  () =>
    JSON.stringify([
      auth.userId,
      auth.sessionGeneration,
      selected.value?.deviceFingerprint,
      notice.value?.kind,
      nativeFullscreen.value,
    ]),
  () => deviceTitle.value,
);
const localChrome = computed(() => nativeFullscreen.value || !hasCommandHost);
function deviceTrigger() {
  return localChrome.value ? deviceToggle.value : windowCommandButton(frame, DEVICE_COMMAND);
}
const connecting = computed(() => phase.value === 'preparing' || phase.value === 'loading');
function stop() {
  stream?.stop();
  stream = undefined;
  transport.value = undefined;
  audio.value = false;
  muted.value = true;
  ptzOpened.value = false;
  hasPlayed.value = false;
  phase.value = 'idle';
  problem.value = '';
  fullscreenProblem.value = '';
}
function clear() {
  request?.abort();
  request = undefined;
  listRequest?.abort();
  listRequest = undefined;
  refreshing.value = false;
  fullDevicesOpen.value = false;
  compactDevicesOpen.value = false;
  if (screen.value) leaveOwnedFullscreen(screen.value);
  stop();
  devices.value = [];
  selected.value = undefined;
  notice.value = undefined;
}
function denied(e: unknown) {
  if (
    e instanceof ApiError &&
    ([401, 403].includes(e.status) || e.code === 'xiaomi_session_expired')
  ) {
    clear();
    notice.value = {
      kind: e.status === 401 && e.code !== 'xiaomi_session_expired' ? 'expired' : 'locked',
      text: message(e),
    };
    return true;
  }
  return false;
}
const noticeAction = computed(() => {
  switch (notice.value?.kind) {
    case 'expired':
      return defaultT('camera.relogin');
    case 'empty':
      return defaultT('camera.refreshDevices');
    case 'error':
      return defaultT('common.retry');
    case 'locked':
      return defaultT('camera.check');
    default:
      return undefined;
  }
});
async function recheck() {
  if (notice.value?.kind === 'expired') {
    props.login();
    return;
  }
  if (!auth.isVerified) {
    await auth.refreshProfile();
    return;
  }
  await refresh();
}
function refreshList() {
  if (notice.value || listRequest) return;
  refreshing.value = true;
  const { userId, sessionGeneration } = auth;
  const controller = (listRequest = new AbortController());
  const { signal } = controller;
  const isCurrent = () =>
    !signal.aborted &&
    active.value &&
    auth.isVerified &&
    auth.userId === userId &&
    auth.sessionGeneration === sessionGeneration;
  const fail = (next: Notice) => {
    clear();
    notice.value = next;
    const shown = notice.value;
    void nextTick(() => {
      if (notice.value !== shown || !canRestoreFocus() || document.activeElement !== document.body)
        return;
      screen.value
        ?.querySelector<HTMLButtonElement>('.gate button')
        ?.focus({ preventScroll: true });
    });
  };
  void (async () => {
    try {
      const access = await meowvOSApi.camera.access(signal);
      if (!isCurrent()) return;
      if (access.serviceAvailable !== true || access.status === 'unavailable') {
        problem.value = defaultT('camera.unavailable');
        return;
      }
      if (access.authorized !== true || access.status !== 'authorized') {
        fail({
          kind: access.status === 'anonymous' ? 'expired' : 'locked',
          text: defaultT(access.status === 'anonymous' ? 'camera.expired' : 'camera.denied'),
        });
        return;
      }
      const result = await meowvOSApi.camera.devices(signal);
      if (!isCurrent()) return;
      if (!result.length) {
        fail({ kind: 'empty', text: defaultT('camera.empty') });
        return;
      }
      devices.value = result;
      const current = selected.value?.deviceFingerprint;
      if (current === undefined) return;
      const device = result.find((d) => d.deviceFingerprint === current);
      if (!device) {
        select(undefined);
        problem.value = defaultT('camera.refreshSelectionMissing');
      } else if (!device.isOnline) {
        select(device);
      } else {
        selected.value = device;
        if (phase.value !== 'error') problem.value = '';
      }
    } catch (e) {
      if (!isCurrent()) return;
      if (
        e instanceof ApiError &&
        ([401, 403].includes(e.status) || e.code === 'xiaomi_session_expired')
      ) {
        fail({
          kind: e.status === 401 && e.code !== 'xiaomi_session_expired' ? 'expired' : 'locked',
          text: message(e),
        });
        return;
      }
      problem.value = message(e);
    } finally {
      if (listRequest === controller) {
        listRequest = undefined;
        refreshing.value = false;
      }
    }
  })();
}
async function refresh() {
  clear();
  const { userId, sessionGeneration } = auth;
  if (!active.value || !userId) return;
  if (!auth.isVerified) {
    notice.value = { kind: 'locked', text: defaultT('camera.unchecked') };
    return;
  }
  const { signal } = (request = new AbortController());
  const isCurrent = () =>
    !signal.aborted &&
    active.value &&
    auth.isVerified &&
    auth.userId === userId &&
    auth.sessionGeneration === sessionGeneration;
  notice.value = { kind: 'checking', text: defaultT('camera.checking') };
  try {
    const access = await meowvOSApi.camera.access(signal);
    if (!isCurrent()) return;
    if (access.serviceAvailable !== true || access.status === 'unavailable') {
      notice.value = { kind: 'error', text: defaultT('camera.unavailable') };
      return;
    }
    if (access.authorized !== true || access.status !== 'authorized') {
      notice.value = {
        kind: access.status === 'anonymous' ? 'expired' : 'locked',
        text: defaultT(access.status === 'anonymous' ? 'camera.expired' : 'camera.denied'),
      };
      return;
    }
    const result = await meowvOSApi.camera.devices(signal);
    if (!isCurrent()) return;
    devices.value = result;
    notice.value = result.length ? undefined : { kind: 'empty', text: defaultT('camera.empty') };
    if (result.length) select(result.find((d) => d.isOnline) ?? result[0]);
  } catch (e) {
    if (isCurrent()) {
      notice.value = {
        kind:
          e instanceof ApiError && e.status === 401 && e.code !== 'xiaomi_session_expired'
            ? 'expired'
            : e instanceof ApiError && [401, 403].includes(e.status)
              ? 'locked'
              : 'error',
        text: message(e),
      };
    }
  }
}
cameraChrome.refresh = refreshList;
watchEffect(() => {
  const visible = props.visible && !!auth.userId && !notice.value;
  cameraChrome.visible = visible;
  cameraChrome.phase = phase.value;
  cameraChrome.status = statusLabel.value;
  cameraChrome.canRefresh = visible && devices.value.length > 0;
  cameraChrome.refreshing = refreshing.value;
});
function select(d?: CameraDevice) {
  stop();
  selected.value = d;
  ptz.value = true;
}
function play() {
  if (!active.value || !video.value || !selected.value?.isOnline) return;
  stop();
  stream = playback(
    video.value,
    selected.value.deviceFingerprint,
    (state, sound, error) => {
      if (error && denied(error)) return;
      if (state === 'preparing' || !sound) {
        muted.value = true;
        if (video.value) video.value.muted = true;
      }
      if (state === 'playing') hasPlayed.value = true;
      phase.value = state;
      if (state !== 'playing') closePtz(!!ptzPanel.value?.contains(document.activeElement));
      audio.value = sound;
      problem.value = error ? message(error) : '';
    },
    (value) => {
      transport.value = value;
    },
  );
  void stream.start();
}
async function move(direction: CameraDirection) {
  const current = stream;
  try {
    await current?.move(direction);
  } catch (e) {
    if (current !== stream) return;
    if (denied(e)) return;
    if (e instanceof ApiError && e.status === 409) stop();
    if (e instanceof ApiError && e.code === 'ptz_model_unverified') {
      ptz.value = false;
      closePtz(!!ptzPanel.value?.contains(document.activeElement));
    }
    problem.value = message(e);
  }
}
function canEnterFullscreen(element: HTMLElement) {
  return (
    screen.value === element && active.value && auth.isVerified && !!auth.userId && !notice.value
  );
}
function canRestoreFocus() {
  return active.value && (props.isForeground?.() ?? true);
}
function closeDevices(restoreFocus = true) {
  fullDevicesOpen.value = false;
  compactDevicesOpen.value = false;
  if (restoreFocus)
    void nextTick(() => {
      if (!drawerOpen.value && canRestoreFocus()) deviceTrigger()?.focus({ preventScroll: true });
    });
}
function toggleDevices() {
  if (!canRestoreFocus() || notice.value || !auth.isVerified || !auth.userId) return;
  if (!drawer.value) {
    collapsed.value = !collapsed.value;
    return;
  }
  if (drawerOpen.value) {
    closeDevices();
    return;
  }
  closePtz(false);
  if (nativeFullscreen.value) fullDevicesOpen.value = true;
  else compactDevicesOpen.value = true;
  void nextTick(() => {
    if (drawerOpen.value && canRestoreFocus()) drawerClose.value?.focus({ preventScroll: true });
  });
}
function measure() {
  const width = screen.value?.clientWidth ?? 0;
  if (!width) return;
  const next = width <= 690;
  if (narrow.value === next) return;
  const hadPanelFocus = devicePanel.value?.contains(document.activeElement);
  narrow.value = next;
  if (!nativeFullscreen.value) closeDevices(!!hadPanelFocus);
}
function chooseDevice(device: CameraDevice) {
  if (drawerOpen.value) closeDevices();
  // 重选当前设备（包括从全屏抽屉返回）不释放本次播放会话。
  if (selected.value?.deviceFingerprint === device.deviceFingerprint) return;
  select(device);
}
function closePtz(restoreFocus = true) {
  if (!ptzOpened.value) return;
  ptzOpened.value = false;
  if (restoreFocus)
    void nextTick(() => {
      if (!ptzOpened.value && canRestoreFocus())
        (phase.value === 'playing' && ptz.value ? ptzToggle.value : fullscreenButton.value)?.focus({
          preventScroll: true,
        });
    });
}
function togglePtz() {
  if (ptzOpened.value) {
    closePtz();
    return;
  }
  if (!ptz.value || phase.value !== 'playing') return;
  ptzOpened.value = true;
  void nextTick(() => {
    if (ptzOpened.value && canRestoreFocus())
      ptzPanel.value?.querySelector('button')?.focus({ preventScroll: true });
  });
}
function leaveOwnedFullscreen(element: HTMLElement) {
  if (document.fullscreenElement === element && typeof document.exitFullscreen === 'function')
    void document.exitFullscreen().catch(() => {});
}
function syncFullscreen() {
  const element = screen.value;
  if (!element) return;
  const entered = document.fullscreenElement === element;
  if (entered === nativeFullscreen.value) return;
  nativeFullscreen.value = entered;
  closeDevices(false);
  closePtz(false);
  measure();
  if (entered && !canEnterFullscreen(element)) {
    leaveOwnedFullscreen(element);
    return;
  }
  const focused = document.activeElement;
  if (element.contains(focused) || focused === document.body)
    void nextTick(() => {
      if (canRestoreFocus()) fullscreenButton.value?.focus({ preventScroll: true });
    });
}
async function toggleFullscreen() {
  const element = screen.value;
  if (!element || !active.value || fullscreenPending) return;
  const leaving = document.fullscreenElement === element;
  if (!leaving && !canEnterFullscreen(element)) return;
  fullscreenPending = true;
  fullscreenProblem.value = '';
  try {
    if (leaving) {
      await document.exitFullscreen();
    } else {
      if (
        document.fullscreenEnabled === false ||
        typeof element.requestFullscreen !== 'function' ||
        typeof document.exitFullscreen !== 'function'
      ) {
        fullscreenProblem.value = defaultT('camera.fullscreenUnsupported');
        return;
      }
      await element.requestFullscreen();
      if (!canEnterFullscreen(element)) leaveOwnedFullscreen(element);
    }
  } catch {
    if (screen.value === element && active.value)
      fullscreenProblem.value = defaultT(
        leaving ? 'camera.fullscreenExitError' : 'camera.fullscreenError',
      );
  } finally {
    fullscreenPending = false;
  }
}
function dismissLayer(event: KeyboardEvent) {
  if (
    event.key !== 'Escape' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.repeat ||
    !canRestoreFocus() ||
    !(drawerOpen.value || ptzOpened.value || nativeFullscreen.value)
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  if (drawerOpen.value) closeDevices();
  else if (ptzOpened.value) closePtz();
  else void toggleFullscreen();
}
onMounted(() => {
  measure();
  if (screen.value && typeof ResizeObserver !== 'undefined') {
    resize = new ResizeObserver(measure);
    resize.observe(screen.value);
  }
  frame = screen.value?.closest('[data-window-frame]');
  frame?.addEventListener('keydown', dismissLayer);
});
watch(
  () => props.isForeground?.(),
  (foreground) => {
    if (foreground === false && !nativeFullscreen.value) {
      closeDevices(false);
      closePtz(false);
    }
  },
);
function visibility() {
  page.value = !document.hidden;
}
watch(
  [active, () => auth.userId, () => auth.isVerified, () => auth.sessionGeneration],
  () => void refresh(),
  { immediate: true, flush: 'sync' },
);
document.addEventListener('visibilitychange', visibility);
document.addEventListener('fullscreenchange', syncFullscreen);
window.addEventListener('pagehide', clear);
onBeforeUnmount(() => {
  cameraChrome.refresh = () => {};
  cameraChrome.visible = false;
  cameraChrome.phase = 'idle';
  cameraChrome.status = defaultT('camera.idle');
  cameraChrome.canRefresh = false;
  cameraChrome.refreshing = false;
  resize?.disconnect();
  frame?.removeEventListener('keydown', dismissLayer);
  clear();
  document.removeEventListener('visibilitychange', visibility);
  document.removeEventListener('fullscreenchange', syncFullscreen);
  window.removeEventListener('pagehide', clear);
});
</script>
<template>
  <section ref="screen" class="camera" @keydown.esc="dismissLayer">
    <div v-if="!auth.userId || notice" class="gate">
      <AppContentState
        v-if="!auth.userId"
        kind="empty"
        app-icon="camera"
        :label="defaultT('camera.remote')"
        :detail="defaultT('camera.signInHint')"
        :action-label="defaultT('auth.loginTab')"
        @action="login"
      />
      <AppContentState
        v-else-if="notice"
        :kind="notice.kind === 'checking' ? 'loading' : notice.kind === 'empty' ? 'empty' : 'error'"
        :icon="
          notice.kind === 'locked' || notice.kind === 'expired'
            ? 'lock'
            : notice.kind === 'empty'
              ? 'camera'
              : undefined
        "
        :label="notice.text"
        :action-label="noticeAction"
        @action="recheck"
      />
    </div>
    <template v-else>
      <Transition name="sidebar-scrim">
        <div
          v-if="drawerOpen"
          class="device-scrim"
          aria-hidden="true"
          @pointerdown.prevent
          @click.stop="closeDevices()"
        />
      </Transition>
      <aside
        v-if="sidebarMounted"
        :data-sidebar-motion="drawer ? 'drawer' : 'inline'"
        :inert="!devicesVisible || undefined"
        :id="devicesId"
        ref="devicePanel"
        :class="{ 'device-drawer': drawer }"
        :aria-label="defaultT('camera.devices')"
      >
        <header class="device-heading">
          <strong>{{ defaultT('camera.devices') }}</strong>
          <button
            v-if="drawer && localChrome"
            type="button"
            class="device-icon meowv-os-control-glow"
            :aria-label="defaultT('camera.refreshDevices')"
            :title="defaultT('camera.refreshDevices')"
            :aria-busy="refreshing || undefined"
            :disabled="refreshing"
            @click="refreshList"
          >
            <UiIcon
              :name="refreshing ? 'loader' : 'refresh'"
              :size="18"
              :class="{ loading: refreshing }"
            />
          </button>
          <button
            v-if="drawer"
            ref="drawerClose"
            type="button"
            class="device-icon meowv-os-control-glow drawer-close"
            :aria-label="defaultT('camera.hideDevices')"
            :title="defaultT('camera.hideDevices')"
            @click="closeDevices()"
          >
            <UiIcon name="close" :size="18" />
          </button>
        </header>
        <button
          v-for="d in devices"
          :key="d.deviceFingerprint"
          type="button"
          class="device-item meowv-os-list-row"
          :aria-pressed="selected === d"
          :title="d.model ? d.displayName + ' · ' + d.model : d.displayName"
          @click="chooseDevice(d)"
        >
          <span class="device-copy">
            <strong>{{ d.displayName }}</strong>
            <span v-if="!d.isOnline || d.model" class="device-meta">
              <small v-if="!d.isOnline">{{ defaultT('camera.offline') }}</small>
              <small v-if="d.model" class="device-model">{{ d.model }}</small>
            </span>
          </span>
        </button>
      </aside>
      <main :inert="drawerOpen || undefined">
        <header v-if="localChrome" class="video-heading">
          <button
            ref="deviceToggle"
            type="button"
            class="video-action"
            :aria-label="deviceLabel"
            :title="deviceLabel"
            :aria-expanded="devicesVisible"
            :aria-controls="devicesVisible ? devicesId : undefined"
            @click="toggleDevices"
          >
            <UiIcon name="layout-sidebar" :size="18" />
            <span class="visual-label" aria-hidden="true">{{ defaultT('camera.devices') }}</span>
          </button>
          <b :title="deviceTitle">{{ deviceTitle }}</b>
          <span class="video-status" aria-live="polite" :data-phase="phase">{{ statusLabel }}</span>
          <button
            type="button"
            class="device-icon meowv-os-control-glow"
            :aria-label="defaultT('camera.refreshDevices')"
            :title="defaultT('camera.refreshDevices')"
            :aria-busy="refreshing || undefined"
            :disabled="refreshing"
            @click="refreshList"
          >
            <UiIcon
              :name="refreshing ? 'loader' : 'refresh'"
              :size="18"
              :class="{ loading: refreshing }"
            />
          </button>
        </header>
        <div class="viewport">
          <video ref="video" playsinline muted disablepictureinpicture></video>
          <div v-if="!running || connecting" class="preview-state">
            <UiIcon
              :name="connecting ? 'loader' : phase === 'error' ? 'warning' : 'camera'"
              :size="24"
              :class="{ loading: connecting }"
            />
            <p v-if="!running && problem" role="status">{{ problem }}</p>
            <button
              v-if="!running"
              type="button"
              class="preview-action meowv-os-primary-button"
              :disabled="!selected?.isOnline"
              @click="play"
            >
              <UiIcon v-if="selected?.isOnline" name="player-play-filled" :size="16" />
              {{
                defaultT(
                  !selected
                    ? 'camera.chooseDevice'
                    : !selected.isOnline
                      ? 'camera.offlineDevice'
                      : phase === 'error'
                        ? 'camera.retryPreview'
                        : 'camera.preview',
                )
              }}
            </button>
            <button
              v-if="!running && selected && !selected.isOnline"
              type="button"
              class="meowv-os-secondary-button"
              @click="refreshList"
            >
              {{ defaultT('camera.refreshDevices') }}
            </button>
          </div>
        </div>
        <p
          v-if="fullscreenProblem || (running && !connecting && problem)"
          class="video-notice"
          role="status"
        >
          {{ fullscreenProblem || problem }}
        </p>
        <footer class="video-controls">
          <button v-if="running" type="button" class="video-action stop-action" @click="stop">
            <UiIcon :name="connecting ? 'close' : 'player-stop'" :size="18" />
            {{ defaultT(connecting ? 'camera.cancelConnection' : 'camera.stop') }}
          </button>
          <button
            type="button"
            class="video-action"
            :aria-label="defaultT(muted ? 'camera.unmute' : 'camera.mute')"
            :title="defaultT(!audio ? 'camera.noAudio' : muted ? 'camera.unmute' : 'camera.mute')"
            :disabled="!audio || phase !== 'playing'"
            @click="video && (video.muted = muted = !muted)"
          >
            <UiIcon :name="muted ? 'volume-off' : 'volume'" :size="18" />
          </button>
          <button
            ref="ptzToggle"
            type="button"
            class="video-action"
            :aria-label="defaultT('camera.ptz')"
            :title="
              defaultT(
                !ptz ? 'camera.noPtz' : phase === 'playing' ? 'camera.ptz' : 'camera.ptzIdle',
              )
            "
            :aria-expanded="ptzOpened"
            :aria-controls="ptzOpened ? ptzId : undefined"
            :disabled="!ptz || phase !== 'playing'"
            @click="togglePtz"
          >
            <UiIcon name="move" :size="18" />
          </button>
          <div
            v-if="ptzOpened"
            :id="ptzId"
            ref="ptzPanel"
            class="ptz-panel"
            role="group"
            :aria-label="defaultT('camera.ptz')"
          >
            <button
              v-for="(label, key) in directions"
              :key="key"
              type="button"
              class="video-action"
              :aria-label="defaultT('camera.pan', { direction: label })"
              :title="defaultT('camera.pan', { direction: label })"
              :disabled="!ptz || phase !== 'playing'"
              @click="move(key)"
            >
              <UiIcon :name="directionIcons[key]" :size="18" />
            </button>
          </div>
          <button
            ref="fullscreenButton"
            type="button"
            class="video-action"
            :aria-label="fullLabel"
            :title="fullLabel"
            @click="toggleFullscreen"
          >
            <UiIcon :name="nativeFullscreen ? 'fullscreen-exit' : 'fullscreen'" :size="18" />
            <span class="sr-only">{{ fullLabel }}</span>
          </button>
        </footer>
      </main>
    </template>
  </section>
</template>
<style scoped>
.camera,
main {
  height: 100%;
  display: flex;
  min-width: 0;
  color: var(--text);
  font-size: var(--text-control-size);
}
.camera {
  --camera-target: var(--control-size-compact);
  position: relative;
  container-type: inline-size;
  background: var(--surface);
}
.gate {
  display: grid;
  place-items: center;
  width: 100%;
  min-width: 0;
  overflow: auto;
}
aside {
  --panel-width: 220px;
  width: var(--panel-width);
  flex: none;
  overflow: auto;
  overscroll-behavior: contain;
  padding: var(--space-3) var(--space-2);
  background: var(--surface);
}
.device-scrim {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: var(--meowv-os-scrim);
}
.device-drawer {
  position: absolute;
  inset: 0 auto 0 0;
  z-index: 3;
  width: min(240px, calc(100% - var(--control-size-touch)));
  box-shadow: var(--panel-shadow);
}
.device-heading,
.device-item,
.video-heading,
.video-controls,
.ptz-panel {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.device-heading {
  margin-bottom: var(--space-1);
  padding: var(--space-1) 10px;
  gap: var(--space-1);
}
.device-heading strong {
  flex: 1;
  color: var(--text-muted);
  font-size: var(--text-caption-size);
  font-weight: 600;
  line-height: var(--leading-caption);
}
.device-icon,
.video-action {
  flex: none;
  min-width: var(--camera-target);
  min-height: var(--camera-target);
  border-radius: var(--radius-control-compact);
  color: var(--text-secondary);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
.device-icon {
  display: inline-grid;
  place-items: center;
  background: transparent;
}
.video-action {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: var(--space-1);
  padding-inline: 0;
  background: transparent;
  white-space: nowrap;
}
.device-item {
  width: 100%;
  min-height: 48px;
  padding: var(--space-2) 10px;
  text-align: start;
}
.device-item[aria-pressed='true'] {
  background: var(--meowv-os-selected);
}
.device-copy {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}
.device-copy strong {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: var(--text-body-size);
  font-weight: 600;
  line-height: 18px;
}
.device-meta {
  display: flex;
  gap: var(--space-1);
  color: var(--text-muted);
  line-height: 16px;
}
.device-meta small {
  font-size: var(--text-caption-size);
  white-space: nowrap;
}
.device-model {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
aside button:focus-visible:not(:disabled) {
  background: var(--meowv-os-focus);
}
main {
  flex: 1;
  flex-direction: column;
  background: transparent;
  color: var(--text);
}
.video-heading,
.video-controls {
  flex: none;
  min-width: 0;
  padding-inline: var(--space-3);
}
.video-heading {
  min-height: 44px;
}
.video-heading b {
  flex: 1;
  min-width: 0;
  margin-inline-start: var(--space-1);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--text-body-size);
  font-weight: 600;
}
.video-heading .video-action,
.stop-action {
  padding-inline: var(--space-2);
  white-space: nowrap;
}
.video-status {
  flex: none;
  color: var(--text-muted);
  font-size: var(--text-caption-size);
  font-weight: 500;
  line-height: 18px;
}
.video-status::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-inline-end: var(--space-1);
  vertical-align: 1px;
  background: currentColor;
  border-radius: 50%;
}
.video-status[data-phase='playing'] {
  color: var(--meowv-os-success);
}
.video-status[data-phase='error'] {
  color: var(--meowv-os-danger);
}
.device-icon:hover:not(:disabled),
.video-action:hover:not(:disabled) {
  color: var(--text);
  background: var(--meowv-os-hover);
}
.device-icon:active:not(:disabled),
.video-action:active:not(:disabled) {
  background: var(--meowv-os-selected);
}
.device-icon:disabled,
.video-action:disabled {
  cursor: default;
  opacity: 0.4;
}
.video-action[aria-expanded='true'] {
  color: var(--text);
  background: var(--meowv-os-selected);
}
.device-icon:focus-visible:not(:disabled),
.video-action:focus-visible:not(:disabled) {
  color: var(--text);
  background: var(--meowv-os-focus);
  outline: none;
}
.viewport {
  flex: 1;
  min-height: 0;
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: #000;
  color: var(--meowv-os-on-image);
}
video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.preview-state {
  z-index: 1;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--space-2);
  max-width: min(100%, 440px);
  max-height: 100%;
  overflow: auto;
  padding: var(--space-2);
  text-align: center;
}
.preview-state > svg,
.preview-state p {
  color: color-mix(in srgb, var(--meowv-os-on-image) 77%, transparent);
}
.preview-action {
  padding-block: 0;
}
.preview-action:disabled {
  opacity: 1;
  color: var(--meowv-os-on-image);
  background: var(--meowv-os-image-badge);
}
.video-notice {
  padding: var(--space-1) var(--space-3) 0;
  color: var(--meowv-os-warning);
  overflow-wrap: anywhere;
  font-size: var(--text-caption-size);
  line-height: 18px;
}
.video-controls {
  position: relative;
  min-height: 48px;
  justify-content: flex-end;
  padding-block: var(--space-1) var(--space-2);
}
.stop-action {
  margin-inline-end: auto;
}
.ptz-panel {
  position: absolute;
  inset: auto var(--space-3) calc(100% + var(--space-1)) auto;
  z-index: 1;
  padding: var(--space-1);
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  background: var(--meowv-os-raised);
  box-shadow: var(--glass-shadow);
}
@media (prefers-reduced-motion: no-preference) {
  .loading {
    animation: camera-loading 1s linear infinite;
  }
}
@keyframes camera-loading {
  to {
    transform: rotate(1turn);
  }
}
@media (forced-colors: active) {
  :where(aside, main) button:focus-visible:not(:disabled) {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
    box-shadow: inset 0 0 0 2px HighlightText;
  }
}
@media (pointer: coarse) {
  .camera {
    --camera-target: var(--control-size-touch);
  }
  .video-heading {
    min-height: 44px;
  }
  .video-controls {
    min-height: 52px;
  }
}
@container (max-width: 690px) {
  .video-heading,
  .video-controls {
    padding-inline: var(--space-2);
  }
}
@container (max-width: 360px) {
  .visual-label {
    display: none;
  }
}
</style>
