<script setup lang="ts">
import { defaultT } from '@/i18n';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { useAuthStore } from '@/features/account';
import { ApiError, meowvOSApi } from '@/core/api';
import type { CameraDevice, CameraDirection } from '@/core/api/types';
import { labels, message, playback, type Phase } from './playback';
import { UiIcon } from '@/shared/icons';
const props = defineProps<{ visible: boolean; login: () => void }>();
const auth = useAuthStore(),
  video = ref<HTMLVideoElement>(),
  screen = ref<HTMLElement>();
const devices = ref<CameraDevice[]>([]),
  selected = ref<CameraDevice>(),
  phase = ref<Phase>('idle');
const notice = ref(''),
  problem = ref(''),
  muted = ref(true),
  audio = ref(false),
  ptz = ref(true),
  collapsed = ref(false);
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
function stop() {
  stream?.stop();
  stream = undefined;
  audio.value = false;
  muted.value = true;
  phase.value = 'idle';
  problem.value = '';
}
function clear() {
  request?.abort();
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
async function refresh() {
  clear();
  if (!active.value || !auth.userId) return;
  const { signal } = (request = new AbortController());
  if (!auth.isVerified) {
    notice.value = defaultT('camera.unchecked');
    return;
  }
  notice.value = defaultT('camera.checking');
  try {
    const access = await meowvOSApi.camera.access(signal);
    if (signal.aborted) return;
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
    if (signal.aborted) return;
    devices.value = result;
    notice.value = result.length ? '' : defaultT('camera.empty');
    select(result.find((d) => d.isOnline) ?? result[0]);
  } catch (e) {
    if (!signal.aborted) notice.value = message(e);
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
function documentExit() {
  void document.exitFullscreen().catch(() => {});
}
function visibility() {
  page.value = !document.hidden;
}
watch([active, () => auth.userId, () => auth.isVerified, () => auth.sessionGeneration], refresh, {
  immediate: true,
  flush: 'sync',
});
document.addEventListener('visibilitychange', visibility);
window.addEventListener('pagehide', clear);
onBeforeUnmount(() => {
  clear();
  document.removeEventListener('visibilitychange', visibility);
  window.removeEventListener('pagehide', clear);
});
</script>
<template>
  <section class="camera">
    <div v-if="!auth.userId || notice" class="gate">
      <UiIcon name="lock" :size="36" /><strong>{{
        auth.userId ? notice : defaultT('camera.signInHint')
      }}</strong>
      <button class="meowv-os-primary-button" v-if="!auth.userId" @click="login">
        {{ defaultT('camera.signIn') }}
      </button>
      <button class="meowv-os-secondary-button" v-else-if="!notice.endsWith('…')" @click="recheck">
        {{ defaultT('camera.check') }}
      </button>
    </div>
    <template v-else>
      <aside v-if="!collapsed">
        <header>
          {{ defaultT('camera.devices') }}
          <button @click="refresh">{{ defaultT('documents.refresh') }}</button>
        </header>
        <button
          v-for="d in devices"
          :key="d.deviceFingerprint"
          :aria-pressed="selected === d"
          @click="select(d)"
        >
          <strong>{{ d.displayName }}</strong><small
            >{{ d.model }} ·
            {{ d.isOnline ? defaultT('camera.online') : defaultT('camera.offline') }}</small
          >
        </button>
      </aside>
      <main ref="screen">
        <header>
          <button @click="collapsed = !collapsed">
            {{
              collapsed ? defaultT('camera.showDevices') : defaultT('camera.hideDevices')
            }}</button><b>{{ selected?.displayName }}</b
          ><span>{{ labels[phase] }}</span>
        </header>
        <div class="viewport">
          <video ref="video" playsinline muted disablepictureinpicture></video>
          <button v-if="!running" :disabled="!selected?.isOnline" @click="play">
            {{ selected?.isOnline ? defaultT('camera.preview') : defaultT('camera.offlineDevice') }}
          </button>
        </div>
        <p role="status" v-if="problem">{{ problem }}</p>
        <footer>
          <button :disabled="!selected?.isOnline" @click="running ? stop() : play()">
            {{ running ? defaultT('camera.stop') : defaultT('camera.play') }}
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
          <button
            @click="
              screen?.matches(':fullscreen')
                ? documentExit()
                : screen
                    ?.requestFullscreen?.()
                    .catch(() => (problem = defaultT('camera.fullscreenError')))
            "
          >
            {{ defaultT('window.fullscreen') }}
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
button:disabled {
  opacity: 0.35;
}
button:enabled:hover {
  background: var(--meowv-os-accent);
  color: white;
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
