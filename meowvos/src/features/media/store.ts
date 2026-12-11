import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import type { MediaAdapter, MediaItem, MediaPhase } from '@/domain/media';
import { createAudioEngine, type AudioEngine, type AudioEngineEvents } from './engine/audioEngine';
import { bindMediaSession, syncMediaPosition, syncMediaSession } from './engine/mediaSession';

/** 资源剩余有效期低于该阈值时重新解析，避免起播即过期。 */
const EXPIRY_MARGIN_MS = 30_000;
const MAX_RETRIES = 2;
const RETRY_DELAYS = [1_000, 3_000] as const;

function errorCodeOf(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  return 'playback_failed';
}

function isAutoplayBlocked(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === 'NotAllowedError'
    : !!error &&
        typeof error === 'object' &&
        (error as { name?: unknown }).name === 'NotAllowedError';
}

function isExpiringSoon(expiresAt?: string | null): boolean {
  if (!expiresAt) return false;
  const time = Date.parse(expiresAt);
  return Number.isFinite(time) && time - Date.now() < EXPIRY_MARGIN_MS;
}

export type MediaEngineFactory = (events: AudioEngineEvents) => AudioEngine;

/** 允许测试或未来的替代实现替换底层引擎；不改变 store 的公开契约。 */
let engineFactory: MediaEngineFactory = createAudioEngine;

export function setMediaEngineFactory(factory: MediaEngineFactory | null): void {
  engineFactory = factory ?? createAudioEngine;
}

/**
 * 系统唯一媒体会话。
 *
 * - 同一时刻只有一个 `HTMLAudioElement` 和一个有效意图；
 * - 队列与解析策略属于各应用适配器，这里只做状态机、竞态与系统集成；
 * - 播放成功才回调 `onPlaying`，应用据此写入历史。
 */
export const useMediaStore = defineStore('media', () => {
  const item = ref<MediaItem | null>(null);
  const phase = ref<MediaPhase>('idle');
  const positionMs = ref(0);
  const durationMs = ref<number | null>(null);
  const seekable = ref(false);
  const volume = ref(1);
  const muted = ref(false);
  const errorCode = ref<string | undefined>();
  const canPrevious = ref(false);
  const canNext = ref(false);
  const intentId = ref(0);

  const adapters = new Map<string, MediaAdapter>();
  let audio: AudioEngine | null = null;
  let controller: AbortController | null = null;
  let navigation: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pausedByUser = false;
  let attempt = 0;

  const snapshot = computed(() => ({
    item: item.value,
    phase: phase.value,
    positionMs: positionMs.value,
    durationMs: durationMs.value,
    seekable: seekable.value,
    volume: volume.value,
    muted: muted.value,
    canPrevious: canPrevious.value,
    canNext: canNext.value,
    errorCode: errorCode.value,
  }));

  const active = computed(() => phase.value === 'playing' || phase.value === 'buffering');

  function registerAdapter(source: string, adapter: MediaAdapter): void {
    adapters.set(source, adapter);
  }

  function clearRetry(): void {
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    retryTimer = undefined;
  }

  function ensureEngine(): AudioEngine {
    if (audio) return audio;
    audio = engineFactory({
      onBuffering: () => {
        if (phase.value === 'playing') phase.value = 'buffering';
      },
      onPlaying: () => {
        const current = item.value;
        if (!current) return;
        phase.value = 'playing';
        errorCode.value = undefined;
        adapters.get(current.source)?.onPlaying?.(current);
      },
      onPaused: () => {
        if (phase.value === 'playing' || phase.value === 'buffering') phase.value = 'paused';
      },
      onTime: (position, duration) => {
        positionMs.value = position;
        if (duration !== null) durationMs.value = duration;
      },
      onEnded: () => {
        void handleEnded();
      },
      onError: () => {
        if (!item.value) return;
        if (phase.value !== 'buffering' && phase.value !== 'playing' && phase.value !== 'paused')
          return;
        fail('media_error');
      },
      onVolume: (value, isMuted) => {
        volume.value = value;
        muted.value = isMuted;
      },
    });
    bindMediaSession({
      play: () => void resume(),
      pause: () => pause(),
      previous: () => void previous(),
      next: () => void next(),
      seek: (position) => seek(position),
    });
    audio.setVolume(volume.value);
    audio.setMuted(muted.value);
    return audio;
  }

  function resetState(target: MediaItem | null, adapter?: MediaAdapter): void {
    item.value = target;
    phase.value = target ? 'resolving' : 'idle';
    errorCode.value = undefined;
    positionMs.value = 0;
    durationMs.value = null;
    seekable.value = false;
    canPrevious.value = !!adapter?.previous;
    canNext.value = !!adapter?.next;
  }

  function scheduleRetry(target: MediaItem, attempt: number): void {
    phase.value = 'retrying';
    errorCode.value = undefined;
    clearRetry();
    retryTimer = setTimeout(
      () => {
        retryTimer = undefined;
        const current = item.value;
        if (!current || current.id !== target.id || current.source !== target.source) return;
        if (pausedByUser) return;
        void startPlayback(target, attempt);
      },
      RETRY_DELAYS[Math.min(attempt - 1, RETRY_DELAYS.length - 1)],
    );
  }

  function fail(code: string): void {
    const current = item.value;
    if (
      current &&
      current.live &&
      code !== 'autoplay_blocked' &&
      !pausedByUser &&
      attempt < MAX_RETRIES
    ) {
      attempt += 1;
      audio?.pause();
      scheduleRetry(current, attempt);
      return;
    }
    phase.value = 'error';
    errorCode.value = code;
    audio?.pause();
  }

  async function startPlayback(target: MediaItem, nextAttempt = 0): Promise<void> {
    const adapter = adapters.get(target.source);
    if (!adapter) {
      resetState(target);
      fail('unsupported_source');
      return;
    }

    attempt = nextAttempt;
    const intent = ++intentId.value;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    navigation?.abort();
    navigation = null;
    clearRetry();
    pausedByUser = false;
    audio?.stop();
    resetState(target, adapter);

    try {
      let resolved = await adapter.resolve(target, signal);
      if (intent !== intentId.value || signal.aborted) return;
      // 只剩很短有效期时重新解析一次；仍过期就按失败处理，避免反复请求。
      if (isExpiringSoon(resolved.expiresAt)) {
        resolved = await adapter.resolve(target, signal);
        if (intent !== intentId.value || signal.aborted) return;
      }
      seekable.value = resolved.seekable;
      const engine = ensureEngine();
      engine.load(resolved.url);
      if (pausedByUser) {
        engine.pause();
        return;
      }
      phase.value = 'buffering';
      await engine.play();
    } catch (error) {
      if (intent !== intentId.value || signal.aborted) return;
      if (isAutoplayBlocked(error)) {
        phase.value = 'paused';
        errorCode.value = 'autoplay_blocked';
        return;
      }
      if (attempt < MAX_RETRIES && target.live) {
        attempt += 1;
        scheduleRetry(target, attempt);
        return;
      }
      phase.value = 'error';
      errorCode.value = errorCodeOf(error);
    }
  }

  /** 显式播放（用户手势），可立即切源。 */
  async function play(target: MediaItem): Promise<void> {
    await startPlayback(target);
  }

  function pause(): void {
    pausedByUser = true;
    clearRetry();
    if (phase.value === 'resolving' || phase.value === 'retrying') {
      controller?.abort();
      phase.value = 'paused';
      return;
    }
    if (phase.value === 'playing' || phase.value === 'buffering') {
      audio?.pause();
      phase.value = 'paused';
    }
  }

  async function resume(): Promise<void> {
    const current = item.value;
    if (!current) return;
    pausedByUser = false;
    // 直播暂停后连接通常已失效，恢复时重新解析；点播沿用已加载资源。
    if (current.live || !audio?.hasSource) {
      await startPlayback(current);
      return;
    }
    try {
      phase.value = 'buffering';
      await ensureEngine().play();
    } catch (error) {
      phase.value = isAutoplayBlocked(error) ? 'paused' : 'error';
      errorCode.value = isAutoplayBlocked(error) ? 'autoplay_blocked' : errorCodeOf(error);
    }
  }

  async function toggle(): Promise<void> {
    if (phase.value === 'playing' || phase.value === 'buffering') {
      pause();
      return;
    }
    if (phase.value === 'resolving' || phase.value === 'retrying') {
      pause();
      return;
    }
    if (item.value) await resume();
  }

  function stop(): void {
    intentId.value++;
    controller?.abort();
    controller = null;
    navigation?.abort();
    navigation = null;
    clearRetry();
    pausedByUser = false;
    audio?.stop();
    resetState(null);
  }

  async function navigate(direction: 'previous' | 'next'): Promise<void> {
    const current = item.value;
    if (!current) return;
    const adapter = adapters.get(current.source);
    const pick = direction === 'next' ? adapter?.next : adapter?.previous;
    if (!adapter || !pick) return;
    navigation?.abort();
    navigation = new AbortController();
    try {
      const target = await pick.call(adapter, current, navigation.signal);
      if (navigation.signal.aborted) return;
      if (target) await startPlayback(target);
    } catch {
      // 切台/切歌失败保留当前条目，不额外打断正在播放的音频。
    }
  }

  async function handleEnded(): Promise<void> {
    const current = item.value;
    if (!current) return;
    const adapter = adapters.get(current.source);
    if (adapter?.onEnded) {
      try {
        const target = await adapter.onEnded(current);
        if (target) await startPlayback(target);
        else phase.value = 'paused';
      } catch {
        phase.value = 'error';
        errorCode.value = 'playback_failed';
      }
      return;
    }
    await next();
  }

  const next = () => navigate('next');
  const previous = () => navigate('previous');

  function seek(position: number): void {
    if (!item.value || !seekable.value || item.value.live) return;
    const limit = durationMs.value ?? Number.POSITIVE_INFINITY;
    const target = Math.min(Math.max(0, position), limit);
    positionMs.value = target;
    audio?.seek(target);
  }

  function setVolume(value: number): void {
    volume.value = Math.min(1, Math.max(0, value));
    audio?.setVolume(volume.value);
    if (volume.value > 0 && muted.value) setMuted(false);
  }

  function setMuted(value: boolean): void {
    muted.value = value;
    audio?.setMuted(value);
  }

  const toggleMute = () => setMuted(!muted.value);

  watch(
    () => [item.value, phase.value] as const,
    ([current, currentPhase]) => syncMediaSession(current, currentPhase),
    { flush: 'post' },
  );

  watch(
    () => [positionMs.value, durationMs.value, seekable.value] as const,
    ([position, duration, canSeek]) => syncMediaPosition(item.value, canSeek, position, duration),
  );

  return {
    item,
    phase,
    positionMs,
    durationMs,
    seekable,
    volume,
    muted,
    errorCode,
    canPrevious,
    canNext,
    snapshot,
    active,
    registerAdapter,
    play,
    pause,
    resume,
    toggle,
    stop,
    next,
    previous,
    seek,
    setVolume,
    setMuted,
    toggleMute,
  };
});
