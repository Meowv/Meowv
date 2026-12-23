import { defaultT } from '@/i18n';
import { meowvOSApi, ApiError } from '@/core/api';
import type { CameraDirection } from '@/core/api/types';
import { mayUseHls, webRtcAttempt } from './playback-webrtc';
export type Phase = 'idle' | 'preparing' | 'loading' | 'playing' | 'buffering' | 'error';
export type PlaybackTransport = 'webrtc' | 'hls';
export type PlaybackUpdate = (state: Phase, audio: boolean, error?: unknown) => void;
export const labels: Record<Phase, string> = {
  idle: defaultT('camera.idle'),
  preparing: defaultT('camera.preparing'),
  loading: defaultT('camera.loading'),
  playing: defaultT('camera.playing'),
  buffering: defaultT('camera.buffering'),
  error: defaultT('camera.error'),
};
export function message(e: unknown) {
  if (e instanceof StreamInterrupted) return defaultT('camera.interrupted');
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 403) return defaultT('camera.revoked');
    if (e.code === 'ptz_model_unverified') return defaultT('camera.noPtz');
    if ([404, 410].includes(e.status)) return defaultT('camera.invalidPreview');
    if (e.status === 409)
      return e.code === 'xiaomi_session_expired'
        ? defaultT('camera.expiredUpstream')
        : defaultT('camera.invalidPreview');
    if (e.status === 429) return defaultT('camera.throttled');
    if (e.status === 503) return defaultT('camera.unavailable');
    if (e.status === 400) return defaultT('camera.invalidDevice');
  }
  return defaultT('camera.network');
}
// 一次用户播放只允许一次 RTC → HLS 回退和一次 HLS 票据恢复。
export function playback(
  video: HTMLVideoElement,
  id: string,
  update: PlaybackUpdate,
  transportChanged?: (transport: PlaybackTransport) => void,
) {
  const controller = new AbortController();
  let current: ReturnType<typeof attempt> | ReturnType<typeof webRtcAttempt> | undefined;
  let started = false,
    renewed = false,
    fastHls = false;
  let held: (() => void) | undefined;
  let holdTimer = 0;

  function releaseHeld() {
    clearTimeout(holdTimer);
    held?.();
    held = undefined;
  }
  function onState(state: Phase, audio: boolean, error?: unknown) {
    if (controller.signal.aborted) return;
    if (!renewed && error instanceof StreamInterrupted) {
      renewed = true;
      update('preparing', false);
      queueMicrotask(() => {
        if (!controller.signal.aborted) void openHls();
      });
      return;
    }
    if (error === undefined) update(state, audio);
    else update(state, audio, error);
  }
  function openHls(release?: () => void) {
    if (controller.signal.aborted) {
      release?.();
      return;
    }
    if (release) {
      // 停止旧 peer 后，仅为无缝共享上游短暂保留租约。
      held = release;
      holdTimer = window.setTimeout(releaseHeld, 5000);
    }
    transportChanged?.('hls');
    current = attempt(video, id, onState, fastHls, releaseHeld);
    return current.start();
  }
  async function start() {
    if (started || controller.signal.aborted) return;
    started = true;
    if (typeof RTCPeerConnection === 'undefined' || typeof MediaStream === 'undefined')
      return openHls();

    update('preparing', false);
    try {
      const caps = await meowvOSApi.camera.capabilities(controller.signal);
      if (controller.signal.aborted) return;
      fastHls = caps.fastHlsEnabled === true;
      if (!caps.webRtcAvailable || caps.transport === 'hls') return openHls();
      transportChanged?.('webrtc');
      current = webRtcAttempt(video, id, caps, update, (error, release) => {
        if (controller.signal.aborted) {
          release?.();
          return;
        }
        if (mayUseHls(error)) {
          void openHls(release);
        } else {
          release?.();
          update('error', false, error);
        }
      });
      return current.start();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (mayUseHls(error, true)) return openHls();
      update('error', false, error);
    }
  }
  return {
    start,
    stop: () => {
      controller.abort();
      current?.stop();
      releaseHeld();
    },
    move: async (direction: CameraDirection) => current?.move(direction),
  };
}
class StreamInterrupted extends Error {}
function attempt(
  video: HTMLVideoElement,
  id: string,
  update: PlaybackUpdate,
  fastHls: boolean,
  onAcquired: () => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let release: (() => Promise<void>) | undefined;
  let player: { destroy(): void } | undefined;
  let timer = 0,
    liveTimer = 0;
  let audio = false,
    started = false;
  let phase: Phase = 'preparing';
  let moving = false,
    lastMove = -Infinity;
  function stop() {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    clearInterval(liveTimer);
    onAcquired();
    player?.destroy();
    player = undefined;
    video.muted = true;
    video.pause();
    video.srcObject = null;
    video.removeAttribute('src');
    video.load();
    void release?.().catch(() => {});
    release = undefined;
  }
  function fail(error: unknown) {
    if (signal.aborted) return;
    stop();
    update('error', false, error);
  }
  function state(next: Phase) {
    if (signal.aborted) return;
    // 重复的 waiting / stalled 事件不能无限延长同一段缓冲的期限。
    if (phase === next && timer) return;
    phase = next;
    clearTimeout(timer);
    if (next !== 'playing')
      timer = window.setTimeout(() => fail(new Error()), next === 'preparing' ? 45000 : 18000);
    update(next, audio);
  }
  async function start() {
    if (started || signal.aborted) return;
    started = true;
    state('preparing');
    try {
      const ticket = await meowvOSApi.camera.start(id);
      onAcquired();
      if (signal.aborted) {
        await ticket.release();
        return;
      }
      release = ticket.release;
      let info = ticket.initial;
      for (let index = 0; info.status === 'preparing' && index < (fastHls ? 32 : 30); index++) {
        await new Promise((resolve) =>
          setTimeout(resolve, fastHls && index < 2 ? (index === 0 ? 350 : 500) : 1000),
        );
        if (signal.aborted) return;
        info = await ticket.status(signal);
        if (signal.aborted) return;
      }
      if (signal.aborted) return;
      if (info.status !== 'ready') throw new Error();
      audio = info.audioAvailable;
      state('loading');
      video.muted = true;
      video.addEventListener('playing', () => state('playing'), { signal });
      for (const event of ['waiting', 'stalled'])
        video.addEventListener(event, () => state('buffering'), { signal });
      video.addEventListener('ended', () => fail(new StreamInterrupted()), { signal });
      video.addEventListener(
        'error',
        () => {
          if (!player || video.error?.code === 4)
            fail(video.error?.code === 2 ? new StreamInterrupted() : new Error());
        },
        { signal },
      );
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = ticket.playlist;
        if (fastHls) {
          let lastSeek = -Infinity;
          liveTimer = window.setInterval(() => {
            if (signal.aborted || video.seeking || phase !== 'playing') return;
            const range = video.seekable;
            if (!range.length || performance.now() - lastSeek < 15000) return;
            const start = range.start(range.length - 1),
              end = range.end(range.length - 1);
            if (Number.isFinite(start) && Number.isFinite(end) && end - video.currentTime > 7) {
              const target = Math.max(start, end - 3);
              if (target > video.currentTime) {
                lastSeek = performance.now();
                video.currentTime = target;
              }
            }
          }, 5000);
        }
      } else {
        const { default: Hls } = await import('hls.js');
        if (signal.aborted) return;
        if (!Hls.isSupported()) throw new Error();
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 10,
          maxBufferLength: 12,
          ...(fastHls
            ? {
                liveSyncDurationCount: 3,
                liveMaxLatencyDurationCount: 5,
                maxLiveSyncPlaybackRate: 1.05,
              }
            : {}),
          xhrSetup(xhr, url) {
            const target = new URL(url, location.href);
            const root = new URL('.', ticket.playlist);
            if (
              target.origin !== root.origin ||
              target.username ||
              target.password ||
              target.search ||
              target.hash ||
              !target.pathname.startsWith(root.pathname) ||
              !/^(master\.m3u8|segments\/[a-zA-Z0-9_-]+\.ts)$/.test(
                target.pathname.slice(root.pathname.length),
              )
            ) {
              xhr.abort();
              throw new Error('Invalid media path');
            }
            xhr.withCredentials = false;
          },
        });
        player = hls;
        let recovered = false;
        hls.on(Hls.Events.ERROR, (_, e) => {
          if (signal.aborted) return;
          const status = e.response?.code ?? 0;
          if ([401, 403, 429].includes(status)) return fail(new ApiError('Playback', status));
          if ([404, 410].includes(status)) return fail(new StreamInterrupted());
          if (!e.fatal) return;
          if (e.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
            recovered = true;
            state('buffering');
            try {
              hls.recoverMediaError();
              return;
            } catch {
              /* 仅允许换一次票据 */
            }
          }
          if (e.type === Hls.ErrorTypes.NETWORK_ERROR || e.type === Hls.ErrorTypes.MEDIA_ERROR)
            fail(new StreamInterrupted());
          else fail(new ApiError('Playback', status));
        });
        hls.attachMedia(video);
        hls.loadSource(ticket.playlist);
      }
      await video.play();
    } catch (e) {
      fail(e);
    }
  }
  async function move(direction: CameraDirection) {
    if (signal.aborted || phase !== 'playing' || moving || performance.now() - lastMove < 650)
      return;
    moving = true;
    lastMove = performance.now();
    try {
      await meowvOSApi.camera.move(id, direction, signal);
    } catch (e) {
      if (!signal.aborted) throw e;
    } finally {
      moving = false;
    }
  }
  return { start, stop, move };
}
