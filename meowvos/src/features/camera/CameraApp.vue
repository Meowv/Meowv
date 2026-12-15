<script setup lang="ts">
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
  left: '左',
  up: '上',
  down: '下',
  right: '右',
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
    notice.value = '登录状态尚未验证，请联网后重新检查';
    return;
  }
  notice.value = '正在检查权限…';
  try {
    const access = await meowvOSApi.camera.access(signal);
    if (signal.aborted) return;
    if (access.serviceAvailable !== true || access.status === 'unavailable') {
      notice.value = '摄像头服务暂不可用';
      return;
    }
    if (access.authorized !== true || access.status !== 'authorized') {
      notice.value = access.status === 'anonymous' ? '登录已失效' : '此账号尚未获得摄像头观看权限';
      return;
    }
    const result = await meowvOSApi.camera.devices(signal);
    if (signal.aborted) return;
    devices.value = result;
    notice.value = result.length ? '' : '暂无可用设备';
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
        auth.userId ? notice : '登录后查看已授权的摄像头'
      }}</strong>
      <button class="meowv-os-primary-button" v-if="!auth.userId" @click="login">登录</button>
      <button class="meowv-os-secondary-button" v-else-if="!notice.endsWith('…')" @click="recheck">
        重新检查
      </button>
    </div>
    <template v-else>
      <aside v-if="!collapsed">
        <header>设备 <button @click="refresh">刷新</button></header>
        <button
          v-for="d in devices"
          :key="d.deviceFingerprint"
          :aria-pressed="selected === d"
          @click="select(d)"
        >
          <strong>{{ d.displayName }}</strong><small
            >{{ d.model }} · {{ d.isOnline ? '在线' : '离线' }}</small
          >
        </button>
      </aside>
      <main ref="screen">
        <header>
          <button @click="collapsed = !collapsed">
            {{ collapsed ? '显示设备' : '隐藏设备' }}</button><b>{{ selected?.displayName }}</b
          ><span>{{ labels[phase] }}</span>
        </header>
        <div class="viewport">
          <video ref="video" playsinline muted disablepictureinpicture></video>
          <button v-if="!running" :disabled="!selected?.isOnline" @click="play">
            {{ selected?.isOnline ? '▶  开始预览' : '设备离线' }}
          </button>
        </div>
        <p role="status" v-if="problem">{{ problem }}</p>
        <footer>
          <button :disabled="!selected?.isOnline" @click="running ? stop() : play()">
            {{ running ? '停止' : '播放' }}
          </button>
          <button
            :disabled="!audio || phase !== 'playing'"
            @click="video && (video.muted = muted = !muted)"
          >
            {{ muted ? '开启声音' : '静音' }}
          </button>
          <button
            v-for="(label, key) in directions"
            :key="key"
            :aria-label="'云台向' + label"
            :disabled="!ptz || phase !== 'playing'"
            @click="move(key)"
          >
            {{ label }}
          </button>
          <button
            @click="
              screen?.matches(':fullscreen')
                ? documentExit()
                : screen?.requestFullscreen?.().catch(() => (problem = '无法进入全屏'))
            "
          >
            全屏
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
