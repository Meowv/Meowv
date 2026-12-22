import { defaultT } from '@/i18n';
import { meowvOSApi, ApiError } from '@/core/api';
import type { CameraDirection } from '@/core/api/types';
export type Phase = 'idle' | 'preparing' | 'loading' | 'playing' | 'buffering' | 'error';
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
// 一个用户发起的播放最多换一次票据。取消、换设备或权限撤销后不重建。
export function playback(
  video: HTMLVideoElement,
  id: string,
  update: (state: Phase, audio: boolean, error?: unknown) => void,
) {
  let stopped = false,
    renewed = false;
  function onState(state: Phase, audio: boolean, error?: unknown) {
    if (stopped) return;
    if (!renewed && error instanceof StreamInterrupted) {
      renewed = true;
      update('preparing', false);
      queueMicrotask(() => {
        if (stopped) return;
        current = attempt(video, id, onState);
        void current.start();
      });
      return;
    }
    if (error === undefined) update(state, audio);
    else update(state, audio, error);
  }
  let current = attempt(video, id, onState);
  return {
    start: () => current.start(),
    stop: () => {
      stopped = true;
      current.stop();
    },
    move: (direction: CameraDirection) => current.move(direction),
  };
}
class StreamInterrupted extends Error {}
function attempt(
  video: HTMLVideoElement,
  id: string,
  update: (state: Phase, audio: boolean, error?: unknown) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let release: (() => Promise<void>) | undefined;
  let player: { destroy(): void } | undefined;
  let timer = 0;
  let audio = false,
    started = false;
  let phase: Phase = 'preparing';
  let moving = false,
    lastMove = -Infinity;
  function stop() {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    player?.destroy();
    player = undefined;
    video.muted = true;
    video.pause();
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
      if (signal.aborted) {
        await ticket.release();
        return;
      }
      release = ticket.release;
      let info = ticket.initial;
      for (let attempt = 0; info.status === 'preparing' && attempt < 30; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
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
      if (video.canPlayType('application/vnd.apple.mpegurl')) video.src = ticket.playlist;
      else {
        const { default: Hls } = await import('hls.js');
        if (signal.aborted) return;
        if (!Hls.isSupported()) throw new Error();
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 10,
          maxBufferLength: 12,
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
