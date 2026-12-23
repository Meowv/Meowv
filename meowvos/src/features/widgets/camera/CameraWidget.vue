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
let request: AbortController | undefined;
let stream: ReturnType<typeof cameraPlayback> | undefined;
const login = computed(() => !props.preview && !auth?.userId);
const action = computed(() =>
  props.t(
    login.value
      ? 'widget.camera.login'
      : live.value
        ? 'camera.stop'
        : running.value
          ? 'camera.cancelConnection'
          : error.value
            ? 'camera.retryPreview'
            : 'camera.preview',
  ),
);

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

function stop() {
  releaseCameraPreview(stop);
  request?.abort();
  request = undefined;
  stream?.stop();
  stream = undefined;
  running.value = live.value = sound.value = false;
  muted.value = true;
  devices.value = [];
  selected.value = undefined;
  error.value = '';
}
function fail(text: string) {
  stop();
  error.value = text;
}
function open() {
  if (props.preview) return;
  if (live.value && stream && video.value && selected.value && auth?.userId && auth.isVerified) {
    const key = transferCameraPreview({
      restore,
      stream,
      video: video.value,
      devices: devices.value,
      selected: selected.value,
      audio: sound.value,
      userId: auth.userId,
      generation: auth.sessionGeneration,
    });
    stream = undefined;
    createVideo();
    stop();
    emit('open-app', 'camera', key);
  } else emit('open-app', 'camera');
}
function attachVideo(element: HTMLVideoElement) {
  video.value = element;
  element.disablePictureInPicture = true;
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
async function toggle() {
  if (props.preview || document.hidden || !video.value) return;
  if (running.value) return stop();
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
  cleanup(() => element.removeEventListener('timeupdate', paintBackdrop));
});
function hide() {
  if (document.hidden) stop();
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
    <div v-if="!running || live" class="controls">
      <button class="toggle" :aria-label="action" :title="action" @click="toggle">
        <UiIcon
          :name="login ? 'lock' : live ? 'player-stop' : error ? 'refresh' : 'player-play-filled'"
          :size="live ? 17 : 22"
        />
      </button>
      <button
        v-if="live && sound"
        :aria-label="t(muted ? 'camera.unmute' : 'camera.mute')"
        :title="t(muted ? 'camera.unmute' : 'camera.mute')"
        @click="video && (video.muted = muted = !muted)"
      >
        <UiIcon :name="muted ? 'volume-off' : 'volume'" :size="17" />
      </button>
    </div>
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
  background: transparent;
}
header,
.controls {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
}
header {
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
.controls {
  justify-self: center;
}
.toggle {
  width: clamp(36px, 30cqh, 52px);
  height: clamp(36px, 30cqh, 52px);
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
.toggle:hover,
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
.live .controls {
  position: absolute;
  inset: auto 8px 8px auto;
  transition: opacity var(--duration-fast) var(--ease-out);
}
.live .controls button {
  width: 32px;
  height: 32px;
  color: inherit;
  background: rgb(0 0 0 / 52%);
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
@media (hover: hover) {
  .live:not(:hover):not(:has(:focus-visible)) .controls {
    opacity: 0;
    pointer-events: none;
  }
}
</style>
