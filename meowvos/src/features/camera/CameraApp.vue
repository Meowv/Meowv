<script setup lang="ts">
import { defaultT } from '@/i18n';
import { ref, computed, nextTick, watch, onBeforeUnmount, useId } from 'vue';
import { useAuthStore } from '@/features/account';
import { ApiError, meowvOSApi } from '@/core/api';
import type { CameraDevice, CameraDirection } from '@/core/api/types';
import { labels, message, playback, type Phase } from './playback';
import { UiIcon } from '@/shared/icons';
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
const devicesId = useId();
const nativeFullscreen = ref(false);
const fullDevicesOpen = ref(false);
let fullscreenPending = false;
const devices = ref<CameraDevice[]>([]),
  selected = ref<CameraDevice>(),
  phase = ref<Phase>('idle');
const notice = ref(''),
  problem = ref(''),
  fullscreenProblem = ref(''),
  muted = ref(true),
  audio = ref(false),
  ptz = ref(true),
  collapsed = ref(false);
const devicesVisible = computed(() =>
  nativeFullscreen.value ? fullDevicesOpen.value : !collapsed.value,
);
const directions: Record<CameraDirection, string> = {
  left: defaultT('camera.left'),
  up: defaultT('camera.up'),
  down: defaultT('camera.down'),
  right: defaultT('camera.right'),
};
const page = ref(!document.hidden);
let request: AbortController | undefined, stream: ReturnType<typeof playback> | undefined;
const active = computed(() => props.visible && page.value);
const running = computed(() => !['idle', 'error'].includes(phase.value));
const connecting = computed(() => phase.value === 'preparing' || phase.value === 'loading');
function stop() {
  stream?.stop();
  stream = undefined;
  audio.value = false;
  muted.value = true;
  phase.value = 'idle';
  problem.value = '';
  fullscreenProblem.value = '';
}
function clear() {
  request?.abort();
  fullDevicesOpen.value = false;
  if (screen.value) leaveOwnedFullscreen(screen.value);
  stop();
  devices.value = [];
  selected.value = undefined;
  notice.value = '';
}
function denied(e: unknown) {
  if (
    e instanceof ApiError &&
    ([401, 403].includes(e.status) || e.code === 'xiaomi_session_expired')
  ) {
    clear();
    notice.value = message(e);
    return true;
  }
  return false;
}
async function recheck() {
  if (!auth.isVerified) {
    await auth.refreshProfile();
    return;
  }
  await refresh();
}
function refreshList() {
  // 列表刷新仍先停止预览、复查权限；只带上本次要恢复的选择。
  if (!notice.value) void refresh(selected.value?.deviceFingerprint ?? null);
}
async function refresh(preferred?: string | null) {
  clear();
  const { userId, sessionGeneration } = auth;
  if (!active.value || !userId) return;
  if (!auth.isVerified) {
    notice.value = defaultT('camera.unchecked');
    return;
  }
  const { signal } = (request = new AbortController());
  const isCurrent = () =>
    !signal.aborted &&
    active.value &&
    auth.isVerified &&
    auth.userId === userId &&
    auth.sessionGeneration === sessionGeneration;
  notice.value = defaultT('camera.checking');
  try {
    const access = await meowvOSApi.camera.access(signal);
    if (!isCurrent()) return;
    if (access.serviceAvailable !== true || access.status === 'unavailable') {
      notice.value = defaultT('camera.unavailable');
      return;
    }
    if (access.authorized !== true || access.status !== 'authorized') {
      notice.value =
        access.status === 'anonymous' ? defaultT('camera.expired') : defaultT('camera.denied');
      return;
    }
    const result = await meowvOSApi.camera.devices(signal);
    if (!isCurrent()) return;
    devices.value = result;
    notice.value = result.length ? '' : defaultT('camera.empty');
    if (!result.length) return;
    if (preferred === undefined) {
      select(result.find((d) => d.isOnline) ?? result[0]);
      return;
    }
    const device = result.find((d) => d.deviceFingerprint === preferred);
    select(device);
    if (device?.isOnline) problem.value = defaultT('camera.previewRefreshed');
    else if (!device && preferred) problem.value = defaultT('camera.refreshSelectionMissing');
  } catch (e) {
    if (isCurrent()) notice.value = message(e);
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
  stream = playback(video.value, selected.value.deviceFingerprint, (state, sound, error) => {
    if (error && denied(error)) return;
    phase.value = state;
    audio.value = sound;
    problem.value = error ? message(error) : '';
  });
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
    if (e instanceof ApiError && e.code === 'ptz_model_unverified') ptz.value = false;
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
function closeFullDevices() {
  fullDevicesOpen.value = false;
  void nextTick(() => {
    if (nativeFullscreen.value && !fullDevicesOpen.value && canRestoreFocus())
      deviceToggle.value?.focus({ preventScroll: true });
  });
}
function toggleDevices() {
  if (!nativeFullscreen.value) {
    collapsed.value = !collapsed.value;
  } else if (fullDevicesOpen.value) {
    closeFullDevices();
  } else {
    fullDevicesOpen.value = true;
    void nextTick(() => {
      if (nativeFullscreen.value && fullDevicesOpen.value && canRestoreFocus())
        drawerClose.value?.focus({ preventScroll: true });
    });
  }
}
function chooseDevice(device: CameraDevice) {
  if (nativeFullscreen.value) closeFullDevices();
  // 重选当前设备（包括从全屏抽屉返回）不释放本次播放会话。
  if (selected.value?.deviceFingerprint === device.deviceFingerprint) return;
  select(device);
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
  fullDevicesOpen.value = false;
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
function fullscreenEscape(event: KeyboardEvent) {
  if (
    !nativeFullscreen.value ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.repeat
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  if (fullDevicesOpen.value) closeFullDevices();
  else void toggleFullscreen();
}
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
  clear();
  document.removeEventListener('visibilitychange', visibility);
  document.removeEventListener('fullscreenchange', syncFullscreen);
  window.removeEventListener('pagehide', clear);
});
</script>
<template>
  <section ref="screen" class="camera" @keydown.esc="fullscreenEscape">
    <div v-if="!auth.userId || notice" class="gate">
      <UiIcon name="lock" :size="36" /><strong>{{
        auth.userId ? notice : defaultT('camera.signInHint')
      }}</strong>
      <button class="meowv-os-primary-button" v-if="!auth.userId" @click="login">
        {{ defaultT('auth.loginTab') }}
      </button>
      <button class="meowv-os-secondary-button" v-else-if="!notice.endsWith('…')" @click="recheck">
        {{ defaultT('camera.check') }}
      </button>
    </div>
    <template v-else>
      <div
        v-if="nativeFullscreen && fullDevicesOpen"
        class="device-scrim"
        aria-hidden="true"
        @pointerdown.prevent
        @click.stop="closeFullDevices"
      />
      <aside
        v-if="devicesVisible"
        :id="devicesId"
        :class="{ 'device-drawer': nativeFullscreen }"
        :aria-label="defaultT('camera.devices')"
      >
        <header>
          {{ defaultT('camera.devices') }}
          <button @click="refreshList">{{ defaultT('documents.refresh') }}</button>
          <button
            v-if="nativeFullscreen"
            ref="drawerClose"
            type="button"
            class="meowv-os-control-glow drawer-close"
            :aria-label="defaultT('camera.hideDevices')"
            @click="closeFullDevices"
          >
            <UiIcon name="close" :size="16" />
          </button>
        </header>
        <button
          v-for="d in devices"
          :key="d.deviceFingerprint"
          :aria-pressed="selected === d"
          @click="chooseDevice(d)"
        >
          <strong>{{ d.displayName }}</strong><small
            >{{ d.model }} ·
            {{ d.isOnline ? defaultT('camera.online') : defaultT('camera.offline') }}</small
          >
        </button>
      </aside>
      <main :inert="(nativeFullscreen && fullDevicesOpen) || undefined">
        <header>
          <button
            ref="deviceToggle"
            type="button"
            :aria-expanded="devicesVisible"
            :aria-controls="devicesVisible ? devicesId : undefined"
            @click="toggleDevices"
          >
            {{
              defaultT(devicesVisible ? 'camera.hideDevices' : 'camera.showDevices')
            }}</button><b>{{ selected?.displayName }}</b
          ><span>{{ labels[phase] }}</span>
        </header>
        <div class="viewport">
          <video ref="video" playsinline muted disablepictureinpicture></video>
          <button v-if="!running" :disabled="!selected?.isOnline" @click="play">
            {{
              defaultT(
                !selected
                  ? 'camera.chooseDevice'
                  : selected.isOnline
                    ? 'camera.preview'
                    : 'camera.offlineDevice',
              )
            }}
          </button>
        </div>
        <p role="status" v-if="problem || fullscreenProblem">{{ problem || fullscreenProblem }}</p>
        <footer>
          <button :disabled="!selected?.isOnline" @click="running ? stop() : play()">
            {{
              defaultT(
                running ? (connecting ? 'camera.cancelConnection' : 'camera.stop') : 'camera.play',
              )
            }}
          </button>
          <button
            :disabled="!audio || phase !== 'playing'"
            @click="video && (video.muted = muted = !muted)"
          >
            {{ muted ? defaultT('camera.unmute') : defaultT('camera.mute') }}
          </button>
          <button
            v-for="(label, key) in directions"
            :key="key"
            :aria-label="defaultT('camera.pan', { direction: label })"
            :disabled="!ptz || phase !== 'playing'"
            @click="move(key)"
          >
            {{ label }}
          </button>
          <button ref="fullscreenButton" type="button" @click="toggleFullscreen">
            {{ defaultT(nativeFullscreen ? 'camera.exitFullscreen' : 'camera.fullscreen') }}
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
  container-type: inline-size;
  font-size: 13px;
}
.camera {
  position: relative;
}
.camera:fullscreen {
  background: #101216;
}
.gate {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 18px;
  width: 100%;
}
aside {
  width: 210px;
  overflow: auto;
  padding: 12px;
  background: var(--meowv-os-tile);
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
  max-width: calc(100% - var(--control-size-touch));
  background: var(--surface);
  box-shadow: var(--panel-shadow);
}
.device-drawer header {
  padding: 0 0 var(--space-2);
}
header,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 10px;
  flex-wrap: wrap;
}
main {
  flex: 1;
  flex-direction: column;
  background: #101216;
  color: white;
}
main header b {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  flex: 1;
  text-align: center;
}
main button,
aside button {
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--meowv-os-hover);
}
.gate .meowv-os-primary-button {
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
aside > button {
  display: grid;
  gap: 5px;
  text-align: left;
  width: 100%;
  margin: 5px 0;
}
small {
  opacity: 0.75;
}
aside > button[aria-pressed='true'] {
  background: var(--meowv-os-selected);
}
main button {
  background: #ffffff16;
}
.drawer-close {
  display: grid;
  place-items: center;
  min-width: var(--control-size-compact);
  min-height: var(--control-size-compact);
  padding: 0;
}
@media (pointer: coarse) {
  .drawer-close {
    min-width: var(--control-size-touch);
    min-height: var(--control-size-touch);
  }
}
button:disabled {
  opacity: 0.35;
}
button:enabled:hover {
  background: var(--meowv-os-accent);
  color: white;
}
aside .drawer-close:hover {
  background: var(--meowv-os-selected);
  color: var(--text);
}
/* 键盘位置应可辨。普通悬停配色留给统一主题精修。 */
:where(aside, main) button:focus-visible:not(:disabled) {
  background-color: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
@media (forced-colors: active) {
  :where(aside, main) button:focus-visible:not(:disabled) {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
  }
}
.viewport {
  flex: 1;
  position: relative;
  display: grid;
  place-items: center;
  background: black;
}
video {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.viewport button {
  z-index: 1;
  padding: 12px 20px;
}
p {
  text-align: center;
  color: #ffc480;
}
footer {
  justify-content: center;
}
@container (max-width:690px) {
  aside {
    width: 150px;
  }
  main button {
    padding: 6px;
  }
}
</style>
