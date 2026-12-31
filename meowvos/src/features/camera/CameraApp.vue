<script setup lang="ts">
import { useSidebarPresence } from '@/shared/ui/desktop-window/sidebarPresence';
import {
  type CameraTransfer,
  claimCameraPreview,
  releaseCameraPreview,
  takeCameraPreview,
} from './previewOwner';
import { defaultT } from '@/i18n';
import { ref, computed, nextTick, watch, onMounted, onBeforeUnmount, useId } from 'vue';
import { useAuthStore } from '@/features/account';
import { ApiError, meowvOSApi } from '@/core/api';
import type { CameraDevice, CameraDirection } from '@/core/api/types';
import { saveAs } from '@/core/files/browser';
import { fileFailure } from '@/domain/file';
import type { WindowCommand } from '@/shared/windows/commands';
import { labels, message, playback, type Phase } from './playback';
import { UiIcon } from '@/shared/icons';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { useWindowCommands, windowCommandButton } from '@/shared/windows/commands';
const props = defineProps<{
  previewKey?: string;
  visible: boolean;
  suspended?: boolean;
  isForeground?: () => boolean;
  login: () => void;
}>();
const auth = useAuthStore(),
  video = ref<HTMLVideoElement>(),
  videoHost = ref<HTMLElement>(),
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
  get left() {
    return defaultT('camera.left');
  },
  get up() {
    return defaultT('camera.up');
  },
  get down() {
    return defaultT('camera.down');
  },
  get right() {
    return defaultT('camera.right');
  },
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
const connecting = computed(() => ['preparing', 'loading', 'buffering'].includes(phase.value));
const statusLabel = computed(() => {
  if (selected.value && !selected.value.isOnline) return defaultT('camera.offlineDevice');
  if (phase.value === 'error' && !hasPlayed.value) return defaultT('camera.previewFailed');
  if (hasPlayed.value && connecting.value && phase.value !== 'buffering')
    return defaultT('camera.reconnecting');
  return labels[phase.value];
});
const page = ref(!document.hidden);
const refreshing = ref(false);
let request: AbortController | undefined,
  listRequest: AbortController | undefined,
  stream: ReturnType<typeof playback> | undefined;
const active = computed(() => !props.suspended && props.visible && page.value);
const pip = ref(false);
const pipPending = ref(false);
// 浏览器可能先派发 leavepictureinpicture，再通知标签页或窗口恢复可见。
const returningFromPip = ref(false);
let pipReturnTimer: number | undefined;
function finishPipReturn() {
  clearTimeout(pipReturnTimer);
  returningFromPip.value = false;
}
watch(
  active,
  (visible) => {
    if (visible) finishPipReturn();
  },
  { flush: 'sync' },
);
const pipSupported = computed(
  () =>
    document.pictureInPictureEnabled &&
    typeof video.value?.requestPictureInPicture === 'function' &&
    typeof document.exitPictureInPicture === 'function',
);
const pipLabel = computed(() => defaultT(pip.value ? 'camera.exitPip' : 'camera.pip'));
const pipIcon = computed(() => (pip.value ? 'picture-in-picture-off' : 'picture-in-picture'));
const pipProblem = ref('');
function leavePip(element = video.value) {
  if (element && document.pictureInPictureElement === element)
    void document.exitPictureInPicture().catch(() => {});
}
function syncPip() {
  const element = video.value;
  const entered = !!element && document.pictureInPictureElement === element;
  if (
    entered &&
    (!stream ||
      props.suspended ||
      !auth.isVerified ||
      !auth.userId ||
      (!active.value && !pip.value))
  ) {
    leavePip(element);
    return;
  }
  if (!entered && pip.value && !active.value && !props.suspended && stream) {
    returningFromPip.value = true;
    pipReturnTimer = window.setTimeout(finishPipReturn, 500);
  }
  pip.value = entered;
  if (entered) finishPipReturn();
  pipProblem.value = '';
}
async function togglePip() {
  const element = video.value;
  if (
    !element ||
    !active.value ||
    !pipSupported.value ||
    pipPending.value ||
    nativeFullscreen.value ||
    (!live.value && !pip.value)
  )
    return;
  const session = stream;
  pipPending.value = true;
  pipProblem.value = '';
  try {
    if (document.pictureInPictureElement === element) await document.exitPictureInPicture();
    else await element.requestPictureInPicture();
    if (!session || stream !== session || element !== video.value) leavePip(element);
    else syncPip();
  } catch {
    if (session === stream && active.value) pipProblem.value = defaultT('camera.pipError');
  } finally {
    pipPending.value = false;
  }
}
const running = computed(() => !['idle', 'error'].includes(phase.value));
const DEVICE_COMMAND = 'view.toggle-devices';
const deviceTitle = computed(() => selected.value?.displayName || defaultT('camera.title'));
const fill = ref(true);
const details = ref<'device' | 'playback'>();
const resolution = ref('');
const hiddenControls = ref(false);
let hideTimer: number | undefined;
let capture: AbortController | undefined;
const live = computed(() => phase.value === 'playing');
const playLabel = computed(() =>
  defaultT(
    running.value
      ? connecting.value
        ? 'camera.cancelConnection'
        : 'camera.stop'
      : phase.value === 'error'
        ? 'camera.retryPreview'
        : 'camera.preview',
  ),
);
const soundLabel = computed(() => defaultT(muted.value ? 'camera.unmute' : 'camera.mute'));
function togglePlay() {
  if (running.value) stop();
  else play();
}
function toggleSound() {
  if (video.value && audio.value && live.value) video.value.muted = muted.value = !muted.value;
}
function updateResolution() {
  const v = video.value;
  resolution.value = v?.videoWidth && v.videoHeight ? v.videoWidth + ' × ' + v.videoHeight : '';
}
function showDetails(kind: 'device' | 'playback') {
  closeDevices(false);
  closePtz(false);
  details.value = details.value === kind ? undefined : kind;
  updateResolution();
}
async function snapshot() {
  const v = video.value;
  if (!live.value || !v || capture) return;
  if (problem.value === defaultT('camera.snapshotError')) problem.value = '';
  const controller = (capture = new AbortController());
  try {
    if (!v.videoWidth || !v.videoHeight || v.readyState < 2) throw new Error();
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error();
    ctx.drawImage(v, 0, 0);
    await saveAs(
      () =>
        new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error())), 'image/png'),
        ),
      'camera-' + Date.now() + '.png',
      controller.signal,
    );
  } catch (error) {
    if (!controller.signal.aborted && fileFailure(error).code !== 'cancelled')
      problem.value = defaultT('camera.snapshotError');
  } finally {
    if (capture === controller) capture = undefined;
  }
}
const commands = computed<WindowCommand[]>(() => {
  if (!active.value || !auth.isVerified || !auth.userId || notice.value || !devices.value.length)
    return [];
  const list: WindowCommand[] = [
    {
      id: 'device.refresh',
      section: 'device',
      label: defaultT('camera.refreshDevices'),
      icon: 'refresh',
      enabled: !refreshing.value,
      invoke: refreshList,
    },
    {
      id: 'device.info',
      section: 'device',
      label: defaultT('camera.deviceInfo'),
      icon: 'info',
      enabled: !!selected.value,
      invoke: () => showDetails('device'),
    },
    ...devices.value.map((d, index): WindowCommand => ({
      id: 'device.select.' + index,
      section: 'device',
      label: d.displayName,
      icon: 'camera',
      radio: true,
      checked: d === selected.value,
      invoke: () => chooseDevice(d),
    })),
    {
      id: 'playback.toggle',
      section: 'playback',
      label: playLabel.value,
      icon: !running.value ? 'player-play' : connecting.value ? 'close' : 'player-stop',
      enabled: !!selected.value?.isOnline,
      invoke: togglePlay,
    },
    {
      id: 'playback.mute',
      section: 'playback',
      label: soundLabel.value,
      icon: muted.value ? 'volume' : 'volume-off',
      enabled: live.value && audio.value,
      invoke: toggleSound,
    },
    {
      id: 'playback.reconnect',
      section: 'playback',
      label: defaultT('camera.reconnect'),
      icon: 'refresh',
      enabled: running.value || phase.value === 'error',
      invoke: play,
    },
    {
      id: 'playback.info',
      section: 'playback',
      label: defaultT('camera.playInfo'),
      icon: 'info',
      enabled: !!selected.value,
      invoke: () => showDetails('playback'),
    },
    {
      id: 'playback.snapshot',
      section: 'playback',
      label: defaultT('camera.snapshot'),
      icon: 'camera',
      enabled: live.value,
      invoke: snapshot,
    },
  ];
  if (ptz.value)
    list.push({
      id: 'playback.ptz',
      section: 'playback',
      label: defaultT('camera.ptz'),
      icon: 'move',
      checked: ptzOpened.value,
      enabled: live.value,
      invoke: togglePtz,
    });
  list.push(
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
    {
      id: 'view.contain',
      section: 'view',
      label: defaultT('camera.contain'),
      icon: 'fit-window',
      radio: true,
      checked: !fill.value,
      invoke: () => {
        fill.value = false;
      },
    },
    {
      id: 'view.cover',
      section: 'view',
      label: defaultT('camera.cover'),
      icon: 'fill-window',
      radio: true,
      checked: fill.value,
      invoke: () => {
        fill.value = true;
      },
    },
    {
      id: 'view.video-fullscreen',
      enabled: !pip.value && !pipPending.value,
      section: 'view',
      label: fullLabel.value,
      icon: 'fullscreen',
      invoke: toggleFullscreen,
    },
  );
  if (pipSupported.value)
    list.push({
      id: 'view.pip',
      section: 'view',
      label: pipLabel.value,
      icon: pipIcon.value,
      enabled: !pipPending.value && (live.value || pip.value),
      invoke: togglePip,
    });
  return list;
});
const hasCommandHost = useWindowCommands(
  () => (nativeFullscreen.value ? [] : commands.value),
  () =>
    JSON.stringify([
      auth.userId,
      auth.sessionGeneration,
      selected.value?.deviceFingerprint,
      devices.value.map((d) => d.deviceFingerprint),
      notice.value?.kind,
      nativeFullscreen.value,
    ]),
);
const localChrome = computed(() => nativeFullscreen.value || !hasCommandHost);
function deviceTrigger() {
  return localChrome.value ? deviceToggle.value : windowCommandButton(frame, DEVICE_COMMAND);
}
function runCommand(id: string) {
  const command = commands.value.find((c) => c.id === id);
  if (canRestoreFocus() && command && command.enabled !== false) void command.invoke('menu');
}
function reveal() {
  hiddenControls.value = false;
  clearTimeout(hideTimer);
  if (nativeFullscreen.value && live.value)
    hideTimer = window.setTimeout(() => {
      hiddenControls.value = true;
    }, 2600);
}
watch([nativeFullscreen, live, drawerOpen, ptzOpened, details], reveal);
let origin: CameraTransfer | undefined;
function returnToWidget() {
  const session = origin;
  if (
    !session ||
    session.stream !== stream ||
    !running.value ||
    props.suspended ||
    document.hidden ||
    !auth.isVerified ||
    session.userId !== auth.userId ||
    auth.sessionGeneration !== session.generation
  )
    return;
  releaseCameraPreview(stop);
  session.audio = audio.value;
  if (session.restore(session, phase.value)) {
    stream = undefined;
    video.value = undefined;
  }
}
function stop() {
  origin = undefined;
  releaseCameraPreview(stop);
  capture?.abort();
  capture = undefined;
  details.value = undefined;
  leavePip();
  stream?.stop();
  stream = undefined;
  audio.value = false;
  muted.value = true;
  ptzOpened.value = false;
  hasPlayed.value = false;
  phase.value = 'idle';
  problem.value = '';
  fullscreenProblem.value = '';
  pipProblem.value = '';
  pip.value = false;
  finishPipReturn();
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
  if (!props.visible) returnToWidget();
  clear();
  const { userId, sessionGeneration } = auth;
  if (!active.value || !userId) return;
  if (!auth.isVerified) {
    notice.value = { kind: 'locked', text: defaultT('camera.unchecked') };
    return;
  }
  const transferred = takeCameraPreview(props.previewKey, userId, sessionGeneration);
  if (transferred) {
    devices.value = transferred.devices;
    selected.value = transferred.selected;
    ptz.value = true;
    claimCameraPreview('app', stop);
    origin = transferred;
    stream = transferred.stream;
    stream.setUpdate(updatePlayback);
    video.value = transferred.video;
    muted.value = transferred.video.muted;
    hasPlayed.value = true;
    updatePlayback(transferred.phase, transferred.audio);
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
function select(d?: CameraDevice) {
  stop();
  selected.value = d;
  ptz.value = true;
}
function play() {
  if (!active.value || !video.value || !selected.value?.isOnline) return;
  stop();
  claimCameraPreview('app', stop);
  stream = playback(video.value, selected.value.deviceFingerprint, updatePlayback);
  void stream.start();
}
function updatePlayback(state: Phase, sound: boolean, error?: unknown) {
  if (error && denied(error)) return;
  if (state === 'error') {
    releaseCameraPreview(stop);
    leavePip();
    pip.value = false;
    finishPipReturn();
    if (!active.value) return;
  }
  if (state === 'preparing' || !sound) {
    muted.value = true;
    if (video.value) video.value.muted = true;
  }
  if (state === 'playing') hasPlayed.value = true;
  phase.value = state;
  if (state !== 'playing') closePtz(!!ptzPanel.value?.contains(document.activeElement));
  audio.value = sound;
  problem.value = error ? message(error) : '';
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
  details.value = undefined;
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
  closeDevices(false);
  details.value = undefined;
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
  details.value = undefined;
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
  if (!element || !active.value || pip.value || pipPending.value || fullscreenPending) return;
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
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat ||
    event.keyCode === 229 ||
    !canRestoreFocus()
  )
    return;
  reveal();
  if (
    !drawerOpen.value &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    event.target instanceof HTMLElement &&
    !event.target.closest('input,textarea,select,[contenteditable]')
  ) {
    const id =
      event.key === ' ' && !event.target.closest('button')
        ? 'playback.toggle'
        : event.key.toLowerCase() === 'm'
          ? 'playback.mute'
          : undefined;
    if (id) {
      event.preventDefault();
      runCommand(id);
      return;
    }
  }
  if (
    event.key !== 'Escape' ||
    !(drawerOpen.value || ptzOpened.value || details.value || nativeFullscreen.value)
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  if (drawerOpen.value) closeDevices();
  else if (ptzOpened.value) closePtz();
  else if (details.value) details.value = undefined;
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
      details.value = undefined;
      closeDevices(false);
      closePtz(false);
    }
  },
);
// 播放器绑定原 video；切换宿主时移动节点，保留解码器、缓冲和直播票据。
watch(
  [videoHost, video],
  ([host, element], _, cleanup) => {
    if (!host) return;
    if (!element) {
      const fresh = document.createElement('video');
      fresh.playsInline = true;
      fresh.muted = true;
      video.value = fresh;
      return;
    }
    element.disablePictureInPicture = false;
    host.replaceChildren(element);
    element.addEventListener('resize', updateResolution);
    element.addEventListener('enterpictureinpicture', syncPip);
    element.addEventListener('leavepictureinpicture', syncPip);
    cleanup(() => {
      element.removeEventListener('resize', updateResolution);
      element.removeEventListener('enterpictureinpicture', syncPip);
      element.removeEventListener('leavepictureinpicture', syncPip);
    });
    if (live.value && element.paused) {
      const session = stream;
      void element.play().catch(() => {
        if (stream === session && live.value) {
          stop();
          problem.value = defaultT('camera.previewFailed');
        }
      });
    }
  },
  { flush: 'post' },
);
function visibility() {
  page.value = !document.hidden;
}
watch(
  [
    () => active.value || ((pip.value || returningFromPip.value) && !props.suspended),
    () => auth.userId,
    () => auth.isVerified,
    () => auth.sessionGeneration,
  ],
  () => void refresh(),
  { immediate: true, flush: 'sync' },
);
watch(
  () => props.previewKey,
  (key) => {
    if (key && active.value && !running.value) void refresh();
  },
);
document.addEventListener('visibilitychange', visibility);
document.addEventListener('fullscreenchange', syncFullscreen);
window.addEventListener('pagehide', clear);
onBeforeUnmount(() => {
  clearTimeout(hideTimer);
  resize?.disconnect();
  frame?.removeEventListener('keydown', dismissLayer);
  returnToWidget();
  clear();
  document.removeEventListener('visibilitychange', visibility);
  document.removeEventListener('fullscreenchange', syncFullscreen);
  window.removeEventListener('pagehide', clear);
});
</script>
<template>
  <section
    ref="screen"
    class="camera"
    :class="{
      immersive: nativeFullscreen,
      quiet: hiddenControls && !drawerOpen && !ptzOpened && !details,
      inactive: isForeground?.() === false,
    }"
    @pointermove="reveal"
    @pointerdown="reveal"
    @keydown="dismissLayer"
  >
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
          <strong>{{ defaultT('camera.mine') }}</strong>
          <button
            data-camera-refresh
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
          :title="d.displayName"
          @click="chooseDevice(d)"
        >
          <UiIcon name="camera" :size="20" />
          <span class="device-copy">
            <strong>{{ d.displayName }}</strong>
            <span v-if="!d.isOnline || (selected === d && phase !== 'idle')" class="device-meta">
              <small>{{ d.isOnline ? statusLabel : defaultT('camera.offlineDevice') }}</small>
            </span>
          </span>
        </button>
      </aside>
      <main :inert="drawerOpen || undefined">
        <header class="video-heading">
          <button
            v-if="localChrome"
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
          </button>
          <b :title="deviceTitle">{{ deviceTitle }}</b>
          <span class="video-status sr-only" aria-live="polite" :data-phase="phase">{{
            statusLabel
          }}</span>
          <button
            v-if="running"
            type="button"
            class="video-action"
            :title="playLabel"
            :aria-label="playLabel"
            @click="togglePlay"
          >
            <UiIcon :name="connecting ? 'close' : 'player-stop'" :size="18" />
          </button>
          <button
            v-if="live && audio"
            type="button"
            class="video-action"
            :aria-label="soundLabel"
            :title="soundLabel"
            @click="toggleSound"
          >
            <UiIcon :name="muted ? 'volume-off' : 'volume'" :size="18" />
          </button>
          <button
            v-if="live"
            type="button"
            class="video-action"
            :title="defaultT('camera.snapshot')"
            :aria-label="defaultT('camera.snapshot')"
            @click="snapshot"
          >
            <UiIcon name="camera" :size="18" />
          </button>
          <button
            v-if="live && ptz"
            ref="ptzToggle"
            type="button"
            class="video-action"
            :aria-label="defaultT('camera.ptz')"
            :title="defaultT('camera.ptz')"
            :aria-expanded="ptzOpened"
            :aria-controls="ptzOpened ? ptzId : undefined"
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
            v-if="pipSupported && (live || pip) && !nativeFullscreen"
            type="button"
            class="video-action"
            :title="pipLabel"
            :aria-label="pipLabel"
            :disabled="pipPending"
            @click="togglePip"
          >
            <UiIcon :name="pipIcon" :size="18" />
          </button>
          <button
            :disabled="pip || pipPending"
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
        </header>
        <div class="viewport" :class="{ live }" tabindex="0" @dblclick="live && toggleFullscreen()">
          <div ref="videoHost" class="video-host" :class="{ fill }"></div>
          <div v-if="!live" class="preview-state" @dblclick.stop>
            <UiIcon v-if="connecting" name="loader" :size="36" class="loading" />
            <strong v-if="connecting">{{ statusLabel }}</strong>
            <p v-if="!running && problem" role="status">{{ problem }}</p>
            <button
              v-if="!running && selected?.isOnline"
              type="button"
              class="preview-action meowv-os-primary-button"
              :class="{ 'play-icon': phase === 'idle' }"
              :aria-label="playLabel"
              :title="playLabel"
              @click="togglePlay"
            >
              <UiIcon v-if="phase === 'idle'" name="player-play-filled" :size="26" />
              <template v-else>{{ playLabel }}</template>
            </button>
            <strong v-else-if="!running">{{
              defaultT(selected ? 'camera.offlineDevice' : 'camera.chooseDevice')
            }}</strong>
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
        <section v-if="details && selected" class="details" aria-live="polite">
          <header>
            <strong>{{
              defaultT(details === 'device' ? 'camera.deviceInfo' : 'camera.playInfo')
            }}</strong>
            <button
              class="video-action"
              :aria-label="defaultT('camera.closeDetails')"
              @click="details = undefined"
            >
              <UiIcon name="close" :size="18" />
            </button>
          </header>
          <p>
            {{ deviceTitle }} ·
            {{
              details === 'device'
                ? defaultT(selected.isOnline ? 'camera.online' : 'camera.offline')
                : statusLabel
            }}
          </p>
          <p v-if="details === 'device' && selected.model">
            {{ defaultT('camera.model') }} · {{ selected.model }}
          </p>
          <template v-if="details === 'playback' && live">
            <p>{{ defaultT('camera.transport') }} · HLS</p>
            <p v-if="resolution">{{ defaultT('camera.resolution') }} · {{ resolution }}</p>
            <p>
              {{ defaultT('camera.sound') }} ·
              {{ defaultT(audio ? 'camera.available' : 'camera.noAudio') }}
            </p>
          </template>
        </section>
        <p
          v-if="pipProblem || fullscreenProblem || (running && !connecting && problem)"
          class="video-notice"
          role="status"
        >
          {{ pipProblem || fullscreenProblem || problem }}
        </p>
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
  --camera-target: 32px;
  position: relative;
  container-type: inline-size;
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
}
.device-scrim {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: var(--meowv-os-scrim);
}
.device-drawer,
.camera.immersive {
  background: var(--surface);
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
  background: color-mix(in srgb, var(--meowv-os-accent) 13%, transparent);
}
.device-item[aria-pressed='true'] > svg {
  color: var(--meowv-os-accent);
}
.inactive .device-item[aria-pressed='true'] {
  background: var(--meowv-os-hover);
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
aside button:focus-visible:not(:disabled) {
  background: var(--meowv-os-focus);
}
main {
  position: relative;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  background: transparent;
  color: var(--text);
}
.video-heading {
  position: relative;
  z-index: 1;
  flex: none;
  min-height: 44px;
  padding-inline: var(--space-3);
  gap: var(--space-1);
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
  margin: 0 var(--space-3) var(--space-3);
  border-radius: var(--radius-card);
  background: var(--meowv-os-hover);
}
.viewport.live {
  background: #000;
}
.viewport:not(.live) .video-host {
  visibility: hidden;
}
.video-host.fill :deep(video) {
  object-fit: cover;
}
.video-host,
.video-host :deep(video) {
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
  color: var(--text-muted);
}
.preview-action {
  padding-block: 0;
}
.preview-action.play-icon {
  width: 60px;
  height: 60px;
  padding: 0 0 0 3px;
  border-radius: 50%;
}
.preview-action.play-icon:hover:not(:disabled) {
  background-color: var(--meowv-os-accent);
  filter: brightness(1.18);
}
.video-notice {
  padding: var(--space-1) var(--space-3) 0;
  color: var(--meowv-os-warning);
  overflow-wrap: anywhere;
  font-size: var(--text-caption-size);
  line-height: 18px;
}
.details {
  position: absolute;
  inset: 48px var(--space-3) auto auto;
  z-index: 2;
  width: min(310px, calc(100% - 24px));
  max-height: calc(100% - 104px);
  overflow: auto;
  padding: var(--space-3);
  border-radius: var(--radius-card);
  background: var(--meowv-os-raised);
  box-shadow: var(--glass-shadow);
  overflow-wrap: anywhere;
  line-height: 1.7;
}
.details header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.details p {
  color: var(--text-secondary);
}
.immersive .viewport {
  margin: 0;
  border-radius: 0;
}
.immersive :is(.video-heading, .video-notice) {
  position: absolute;
  inset: var(--space-3) var(--space-3) auto;
  z-index: 1;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--surface) 86%, transparent);
  backdrop-filter: blur(18px);
  transition: opacity var(--duration-fast) var(--ease-out);
}
.immersive .video-notice {
  top: auto;
  bottom: var(--space-3);
  padding: var(--space-2);
}
.quiet .video-heading:not(:has(:focus-visible)) {
  opacity: 0;
  pointer-events: none;
}
.quiet main {
  cursor: none;
}
.ptz-panel {
  position: absolute;
  inset: calc(100% + var(--space-1)) var(--space-3) auto auto;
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
  }
}
@media (pointer: coarse) {
  .camera {
    --camera-target: var(--control-size-touch);
  }
  .video-heading {
    min-height: 52px;
  }
}
@container (max-width: 690px) {
  .video-heading {
    padding-inline: var(--space-2);
  }
}
@container (max-width: 470px) {
  .video-heading {
    gap: 2px;
    padding-inline: 4px;
  }
}
@container (max-width: 360px) {
  .video-heading {
    gap: 0;
  }
  .video-action {
    min-width: min(var(--camera-target), 11cqw);
  }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .immersive :is(.video-heading, .video-notice) {
    background: var(--surface);
    backdrop-filter: none;
  }
}
</style>
