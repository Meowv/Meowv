<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useAuthStore } from '@/features/account';
import {
  cameraPlayback,
  cameraProblem,
  claimCameraPreview,
  releaseCameraPreview,
  transferCameraPreview,
  type CameraTransfer,
  type CameraUpdate,
} from '@/features/camera';
import type { CameraDevice } from '@/core/api/types';
import { meowvOSApi } from '@/core/api';
import { UiIcon } from '@/shared/icons';
import type { WidgetCardProps } from '../contract';

const props = defineProps<WidgetCardProps>();
const emit = defineEmits<{ 'open-app': [string, string?] }>();
const auth = props.preview ? undefined : useAuthStore();
const video = ref<HTMLVideoElement>();
const backdrop = ref<HTMLCanvasElement>();
const devices = ref<CameraDevice[]>([]);
const selected = ref<CameraDevice>();
const layer = ref<HTMLElement>();
const error = ref('');
const running = ref(false);
const live = ref(false);
const sound = ref(false);
const muted = ref(true);
const pip = ref(false);
const pipPending = ref(false);
// 浏览器可能先派发 leavepictureinpicture，再通知标签页恢复可见。
const returningFromPip = ref(false);
let pipReturnTimer: number | undefined;
let request: AbortController | undefined;
let stream: ReturnType<typeof cameraPlayback> | undefined;
const login = computed(() => !props.preview && !auth?.userId);
const action = computed(() =>
  props.t(
    login.value ? 'widget.camera.login' : error.value ? 'camera.retryPreview' : 'camera.preview',
  ),
);
const pipSupported = computed(
  () =>
    !props.preview &&
    document.pictureInPictureEnabled &&
    typeof video.value?.requestPictureInPicture === 'function' &&
    typeof document.exitPictureInPicture === 'function',
);
const pipLabel = computed(() => props.t(pip.value ? 'camera.exitPip' : 'camera.pip'));

// 低分辨率背景跟随媒体时间更新，前景直接显示原视频。
function paintBackdrop() {
  const source = video.value;
  const canvas = backdrop.value;
  if (
    !live.value ||
    !canvas ||
    !source ||
    source.readyState < 2 ||
    !source.videoWidth ||
    !source.videoHeight
  )
    return;
  const scale = 96 / Math.max(source.videoWidth, source.videoHeight);
  const width = Math.max(1, Math.round(source.videoWidth * scale));
  const height = Math.max(1, Math.round(source.videoHeight * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  canvas.getContext('2d')?.drawImage(source, 0, 0, width, height);
}
watch(live, paintBackdrop, { flush: 'post' });

function finishPipReturn() {
  clearTimeout(pipReturnTimer);
  returningFromPip.value = false;
}
function leavePip(element = video.value) {
  if (element && document.pictureInPictureElement === element)
    void document.exitPictureInPicture().catch(() => {});
}
function syncPip() {
  const element = video.value;
  const entered = !!element && document.pictureInPictureElement === element;
  if (
    entered &&
    (!stream || props.preview || !auth?.isVerified || !auth.userId || (!live.value && !pip.value))
  ) {
    leavePip(element);
    return;
  }
  if (!entered && pip.value && document.hidden && stream) {
    returningFromPip.value = true;
    pipReturnTimer = window.setTimeout(() => {
      finishPipReturn();
      if (document.hidden && !pip.value) stop();
    }, 500);
  }
  pip.value = entered;
  if (entered) finishPipReturn();
}
async function togglePip() {
  const element = video.value;
  if (
    !element ||
    props.preview ||
    !pipSupported.value ||
    pipPending.value ||
    (!live.value && !pip.value)
  )
    return;
  const session = stream;
  pipPending.value = true;
  try {
    if (document.pictureInPictureElement === element) await document.exitPictureInPicture();
    else await element.requestPictureInPicture();
    if (!session || stream !== session || element !== video.value) leavePip(element);
    else syncPip();
  } catch {
    // 拒绝切换时保留原预览。
  } finally {
    pipPending.value = false;
  }
}
function stop() {
  releaseCameraPreview(stop);
  request?.abort();
  request = undefined;
  leavePip();
  stream?.stop();
  stream = undefined;
  running.value = live.value = sound.value = false;
  muted.value = true;
  devices.value = [];
  selected.value = undefined;
  error.value = '';
  pip.value = false;
  finishPipReturn();
}
function fail(text: string) {
  stop();
  error.value = text;
}
function open() {
  if (props.preview) return;
  if (live.value && stream && video.value && selected.value && auth?.userId && auth.isVerified) {
    const element = video.value;
    const key = transferCameraPreview({
      restore,
      stream,
      video: element,
      devices: devices.value,
      selected: selected.value,
      audio: sound.value,
      userId: auth.userId,
      generation: auth.sessionGeneration,
    });
    leavePip(element);
    stream = undefined;
    createVideo();
    stop();
    emit('open-app', 'camera', key);
  } else emit('open-app', 'camera');
}
function attachVideo(element: HTMLVideoElement) {
  video.value = element;
  element.disablePictureInPicture = false;
  layer.value?.replaceChildren(element);
}
function createVideo() {
  const element = document.createElement('video');
  element.muted = true;
  element.playsInline = true;
  attachVideo(element);
}
watch(
  layer,
  (host) => {
    if (host) createVideo();
  },
  { flush: 'sync' },
);

const update: CameraUpdate = (phase, audio, problem) => {
  if (phase === 'error') return fail(cameraProblem(problem));
  live.value = phase === 'playing';
  sound.value = audio;
  if (!audio && video.value) video.value.muted = muted.value = true;
};
const restore: CameraTransfer['restore'] = (session, phase) => {
  if (
    !layer.value ||
    !auth?.isVerified ||
    auth.userId !== session.userId ||
    auth.sessionGeneration !== session.generation ||
    props.preview ||
    document.hidden
  )
    return false;
  if (!claimCameraPreview('widget', stop)) return false;
  devices.value = session.devices;
  selected.value = session.selected;
  running.value = true;
  error.value = '';
  stream = session.stream;
  stream.setUpdate(update);
  attachVideo(session.video);
  muted.value = session.video.muted;
  update(phase, session.audio);
  if (session.video.paused && live.value)
    void session.video.play().catch(() => {
      if (stream === session.stream) fail(props.t('camera.previewFailed'));
    });
  return true;
};
async function startPreview() {
  if (props.preview || document.hidden || !video.value) return;
  if (running.value) return;
  if (!auth?.userId) return open();
  if (!auth.isVerified) return fail(props.t('camera.unchecked'));
  if (!claimCameraPreview('widget', stop)) return fail(props.t('widget.camera.busy'));
  const { signal } = (request = new AbortController());
  running.value = true;
  error.value = '';
  try {
    const access = await meowvOSApi.camera.access(signal);
    if (signal.aborted) return;
    if (!access.serviceAvailable || access.status === 'unavailable')
      return fail(props.t('camera.unavailable'));
    if (!access.authorized || access.status !== 'authorized')
      return fail(props.t('widget.camera.access'));
    const result = await meowvOSApi.camera.devices(signal);
    if (signal.aborted || !video.value) return;
    const device = result.find((d) => d.isOnline);
    if (!device) return fail(props.t(result.length ? 'camera.offlineDevice' : 'camera.empty'));
    devices.value = result;
    selected.value = device;
    video.value.muted = true;
    stream = cameraPlayback(video.value, device.deviceFingerprint, update);
    await stream.start();
  } catch (e) {
    if (!signal.aborted) fail(cameraProblem(e));
  }
}
watch(video, (element, _, cleanup) => {
  if (!element) return;
  element.addEventListener('timeupdate', paintBackdrop);
  element.addEventListener('enterpictureinpicture', syncPip);
  element.addEventListener('leavepictureinpicture', syncPip);
  cleanup(() => {
    element.removeEventListener('timeupdate', paintBackdrop);
    element.removeEventListener('enterpictureinpicture', syncPip);
    element.removeEventListener('leavepictureinpicture', syncPip);
  });
});
function hide() {
  if (!document.hidden) return finishPipReturn();
  if (!pip.value && !returningFromPip.value) stop();
}
if (auth) {
  watch(
    [() => auth.userId, () => auth.isVerified, () => auth.sessionGeneration, () => props.preview],
    stop,
    { flush: 'sync' },
  );
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', stop);
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pagehide', stop);
    stop();
  });
}
</script>

<template>
  <div class="camera-card" :class="{ live }" @click.stop>
    <canvas v-if="live" ref="backdrop" aria-hidden="true"></canvas>
    <div v-if="!preview" ref="layer" class="video-layer"></div>
    <header>
      <strong class="truncate">{{ selected?.displayName || t('widget.camera') }}</strong>
    </header>
    <button
      v-if="live"
      class="open-video"
      :aria-label="t('widget.camera.open')"
      :title="t('widget.camera.open')"
      @click="open"
    ></button>

    <button
      v-if="!running"
      class="toggle"
      :aria-label="action"
      :title="action"
      @click="startPreview"
    >
      <UiIcon :name="login ? 'lock' : error ? 'refresh' : 'player-play-filled'" :size="22" />
    </button>
    <button
      v-if="live && sound"
      type="button"
      class="sound"
      :aria-pressed="!muted"
      @pointerdown.stop
      :aria-label="t(muted ? 'camera.unmute' : 'camera.mute')"
      :title="t(muted ? 'camera.unmute' : 'camera.mute')"
      @click="video && (video.muted = muted = !muted)"
    >
      <UiIcon :name="muted ? 'volume-off' : 'volume'" :size="17" />
    </button>
    <button
      v-if="pipSupported && (live || pip)"
      type="button"
      class="pip"
      :aria-label="pipLabel"
      :title="pipLabel"
      :disabled="pipPending"
      @pointerdown.stop
      @click="togglePip"
    >
      <UiIcon :name="pip ? 'picture-in-picture-off' : 'picture-in-picture'" :size="17" />
    </button>
    <small v-if="!live" :class="{ connecting: running }" role="status">{{
      running ? t('widget.camera.connecting') : error || (login ? action : '')
    }}</small>
  </div>
</template>
<style scoped>
.camera-card {
  position: relative;
  height: 100%;
  display: grid;
  grid-template-rows: 1fr auto 1fr;
  container-type: size;
  overflow: hidden;
  color: var(--text);
  background: radial-gradient(
    ellipse at 50% 65%,
    color-mix(in srgb, var(--meowv-os-accent) 16%, transparent),
    transparent 72%
  );
}
.camera-card:not(.live) .video-layer {
  visibility: hidden;
}
canvas,
.video-layer,
.video-layer :deep(video) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
canvas {
  object-fit: cover;
  transform: scale(1.2);
  filter: blur(10px) brightness(0.68);
}
.video-layer :deep(video) {
  object-fit: contain;
  object-position: center bottom;
  background: transparent;
}
header {
  position: relative;
  display: flex;
  align-items: center;

  align-self: start;
  padding: 14px;
  font-size: var(--text-caption-size);
  min-width: 0;
}

button {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: transparent;
  color: inherit;
}
button:hover {
  background: var(--meowv-os-hover);
}
button:focus-visible {
  outline: 2px solid currentColor;
}
.toggle {
  position: relative;
  justify-self: center;
  width: clamp(36px, 30cqh, 52px);
  height: clamp(36px, 30cqh, 52px);
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
.toggle:hover {
  background-color: var(--meowv-os-accent);
  filter: brightness(1.18);
}
.live button:hover {
  filter: brightness(1.18);
}
small {
  text-align: center;
  align-self: center;
  padding-inline: 8px;
  font-size: var(--text-caption-size);
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.live {
  color: var(--meowv-os-on-image);
}
.live header {
  background: linear-gradient(#000a, transparent);
}
.live:has(.sound, .pip) header {
  padding-inline-end: calc(3cqw + max(32px, 19cqh) + 10px);
}
.live:has(.sound):has(.pip) header {
  padding-inline-end: calc(3cqw + max(32px, 19cqh) + max(32px, 19cqh) + 14px);
}
.live .sound,
.live .pip {
  color: var(--meowv-os-on-image);
}
.pip {
  position: absolute;
  top: 3cqh;
  right: 3cqw;
  z-index: 1;
  width: max(32px, 19cqh);
  height: max(32px, 19cqh);
  aspect-ratio: 1;
  border-radius: var(--radius-pill);
  background: transparent;
  cursor: pointer;
  touch-action: manipulation;
}
.live:has(.pip) .sound {
  right: calc(3cqw + max(32px, 19cqh) + 4px);
}
@media (hover: hover) and (pointer: fine) {
  .camera-card:not(:hover) > .pip:not(:focus-visible) {
    pointer-events: none;
    opacity: 0;
  }
}
@media (pointer: coarse) {
  .pip {
    top: 0;
    right: 1%;
    min-width: 44px;
    min-height: 44px;
  }
  .live:has(.pip) .sound {
    right: calc(1% + 48px);
  }
  .live:has(.sound, .pip) header {
    padding-inline-end: 56px;
  }
  .live:has(.sound):has(.pip) header {
    padding-inline-end: 104px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .pip {
    transition: opacity var(--duration-fast) var(--ease-out);
  }
}
.connecting {
  grid-row: 2;
  font-size: var(--text-body-size);
}
.live .open-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 0;
  background: transparent;
  cursor: pointer;
}
.open-video:focus-visible {
  outline-offset: -3px;
}
</style>
<style scoped src="../runtime/widgetSound.css"></style>
