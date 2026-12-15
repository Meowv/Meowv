import { meowvOSApi, ApiError } from '@/core/api';
import type { CameraDirection } from '@/core/api/types';
export type Phase = 'idle' | 'preparing' | 'loading' | 'playing' | 'buffering' | 'error';
export const labels: Record<Phase, string> = {
  idle: '已停止',
  preparing: '正在准备',
  loading: '正在连接',
  playing: '正在播放',
  buffering: '正在缓冲',
  error: '连接已断开',
};
export function message(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 403) return '观看权限已失效，请重新检查';
    if (e.code === 'ptz_model_unverified') return '该设备暂不支持云台控制';
    if ([404, 410].includes(e.status)) return '预览已失效，请重新播放';
    if (e.status === 409)
      return e.code === 'xiaomi_session_expired' ? '小米服务登录已过期' : '预览已失效，请重新播放';
    if (e.status === 429) return '操作过于频繁，请稍后重试';
    if (e.status === 503) return '摄像头服务暂不可用';
    if (e.status === 400) return '设备不可用或不支持此操作';
  }
  return '连接失败，请检查网络后重试';
}
export function playback(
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
      for (const event of ['error', 'ended']) video.addEventListener(event, fail, { signal });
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
        hls.on(Hls.Events.ERROR, (_, e) => {
          const status = e.response?.code ?? 0;
          if (e.fatal || [401, 403, 404, 410].includes(status))
            fail(new ApiError('Playback', status));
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
