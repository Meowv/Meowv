/** 换源时释放旧元素与监听器，任一时刻只有一个有效音源。 */
export interface AudioEngineEvents {
  onBuffering(generation: number): void;
  onPlaying(generation: number): void;
  onPaused(generation: number): void;
  onTime(positionMs: number, durationMs: number | null, generation: number): void;
  onEnded(generation: number): void;
  onError(generation: number): void;
  onVolume(volume: number, muted: boolean, generation: number): void;
}

export interface AudioEngine {
  readonly element: HTMLAudioElement | null;
  readonly hasSource: boolean;
  load(url: string, generation: number): void;
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  seek(positionMs: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

export function createAudioEngine(events: AudioEngineEvents): AudioEngine {
  let element: HTMLAudioElement | null = null;
  let desiredVolume = 1;
  let desiredMuted = false;
  let disposed = false;
  let unbind = () => {};

  function stop() {
    const old = element;
    element = null;
    unbind();
    unbind = () => {};
    if (!old) return;
    old.pause();
    old.removeAttribute('src');
    old.load();
  }

  return {
    get element() {
      return element;
    },
    get hasSource() {
      return !!element;
    },
    load(url, generation) {
      stop();
      if (disposed) throw new Error('media_engine_disposed');
      if (typeof Audio === 'undefined') throw new Error('audio_unsupported');
      const audio = new Audio();
      audio.preload = 'auto';
      audio.volume = desiredVolume;
      audio.muted = desiredMuted;
      element = audio;
      const removers: (() => void)[] = [];
      const bind = (name: string, handler: () => void) => {
        const guarded = () => {
          if (element === audio && !disposed) handler();
        };
        audio.addEventListener(name, guarded);
        removers.push(() => audio.removeEventListener(name, guarded));
      };
      bind('timeupdate', () => {
        const duration = audio.duration;
        events.onTime(
          Number.isFinite(audio.currentTime)
            ? Math.max(0, Math.round(audio.currentTime * 1000))
            : 0,
          Number.isFinite(duration) && duration > 0 ? Math.round(duration * 1000) : null,
          generation,
        );
      });
      bind('playing', () => {
        if (!audio.paused) events.onPlaying(generation);
      });
      bind('waiting', () => events.onBuffering(generation));
      bind('stalled', () => events.onBuffering(generation));
      // 自然结束会先触发 pause，再触发 ended。保留结束事件的队列切换语义。
      bind('pause', () => {
        if (!audio.ended) events.onPaused(generation);
      });
      bind('ended', () => events.onEnded(generation));
      bind('error', () => events.onError(generation));
      bind('volumechange', () => events.onVolume(audio.volume, audio.muted, generation));
      unbind = () => removers.forEach((remove) => remove());
      // 部分直播不支持 CORS；保持原来的原生媒体加载方式。
      audio.src = url;
      audio.load();
    },
    play() {
      return element ? element.play() : Promise.reject(new Error('media_source_missing'));
    },
    pause() {
      element?.pause();
    },
    stop,
    seek(positionMs) {
      if (!element || !Number.isFinite(positionMs)) return;
      try {
        element.currentTime = Math.max(0, positionMs) / 1000;
      } catch {
        /* 未就绪的流不可 seek。 */
      }
    },
    setVolume(value) {
      if (!Number.isFinite(value)) return;
      desiredVolume = Math.min(1, Math.max(0, value));
      if (element) element.volume = desiredVolume;
    },
    setMuted(value) {
      desiredMuted = value;
      if (element) element.muted = value;
    },
    dispose() {
      disposed = true;
      stop();
    },
  };
}
