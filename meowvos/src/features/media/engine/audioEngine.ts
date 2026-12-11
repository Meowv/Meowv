/**
 * 单一 `HTMLAudioElement` 的薄封装。
 *
 * 引擎不判断“当前意图”：所有事件都交给媒体 store，由它用 intentId 过滤旧事件。
 * 这样快速切源时旧元素事件无法覆盖新条目。
 */

export interface AudioEngineEvents {
  onBuffering(): void;
  onPlaying(): void;
  onPaused(): void;
  onTime(positionMs: number, durationMs: number | null): void;
  onEnded(): void;
  onError(): void;
  onVolume(volume: number, muted: boolean): void;
}

export interface AudioEngine {
  /** 惰性创建，首次 load/play 才实例化；预览与纯浏览不会创建。 */
  readonly element: HTMLAudioElement | null;
  readonly hasSource: boolean;
  load(url: string): void;
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  seek(positionMs: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

function mediaDuration(element: HTMLAudioElement): number | null {
  const seconds = element.duration;
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null;
}

export function createAudioEngine(events: AudioEngineEvents): AudioEngine {
  let element: HTMLAudioElement | null = null;
  let sourceLoaded = false;
  let disposed = false;

  function bind(audio: HTMLAudioElement): void {
    audio.addEventListener('timeupdate', () => {
      events.onTime(Math.round(audio.currentTime * 1000), mediaDuration(audio));
    });
    audio.addEventListener('playing', events.onPlaying);
    audio.addEventListener('waiting', events.onBuffering);
    audio.addEventListener('stalled', events.onBuffering);
    audio.addEventListener('pause', events.onPaused);
    audio.addEventListener('ended', events.onEnded);
    audio.addEventListener('error', events.onError);
    audio.addEventListener('volumechange', () => events.onVolume(audio.volume, audio.muted));
  }

  function ensure(): HTMLAudioElement {
    if (disposed) throw new Error('media_engine_disposed');
    if (element) return element;
    if (typeof Audio === 'undefined') throw new Error('audio_unsupported');
    const audio = new Audio();
    audio.preload = 'auto';
    // 不设置 crossOrigin：部分直播源未返回 CORS 头，强制跨域会直接拒绝播放。
    bind(audio);
    element = audio;
    return audio;
  }

  return {
    get element() {
      return element;
    },
    get hasSource() {
      return sourceLoaded;
    },
    load(url: string) {
      const audio = ensure();
      sourceLoaded = true;
      audio.src = url;
      audio.load();
    },
    play() {
      return ensure().play();
    },
    pause() {
      element?.pause();
    },
    stop() {
      if (!element) return;
      element.pause();
      element.removeAttribute('src');
      element.load();
      sourceLoaded = false;
    },
    seek(positionMs: number) {
      if (!element || !Number.isFinite(positionMs)) return;
      element.currentTime = Math.max(0, positionMs) / 1000;
    },
    setVolume(volume: number) {
      if (!element) return;
      element.volume = Math.min(1, Math.max(0, volume));
    },
    setMuted(muted: boolean) {
      if (!element) return;
      element.muted = muted;
    },
    dispose() {
      disposed = true;
      element?.pause();
      if (element) element.removeAttribute('src');
      element = null;
      sourceLoaded = false;
    },
  };
}
