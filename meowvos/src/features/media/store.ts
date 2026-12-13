import { computed, ref, shallowReactive, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { defaultT } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { mediaErrorMessage } from './format';
import type { MediaAdapter, MediaItem, MediaPhase, MediaSource } from '@/domain/media';
import { createAudioEngine, type AudioEngine, type AudioEngineEvents } from './engine/audioEngine';
import { bindMediaSession, syncMediaPosition, syncMediaSession } from './engine/mediaSession';

/** 资源剩余有效期低于该阈值时重新解析，避免起播即过期。 */
interface SourceMemory {
  item: MediaItem;
  positionMs: number;
  durationMs: number | null;
}

type StoredMemory = Partial<Record<MediaSource, SourceMemory>> & {
  daily?: { day: number; id: string };
};
const MEMORY_KEY = 'media-playback';
const MEMORY_WRITE_MS = 5_000;

function knownDuration(value?: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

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

/** 让取消也能结束不合作的解析 Promise，同时不接收迟到结果。 */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) {
      promise.catch(() => {});
      abort();
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', abort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      },
    );
  });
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
 * - 同一时刻只有一个有效的 `HTMLAudioElement` 和一个有效意图；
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
  const canPrevious = computed(() => !!item.value && sourceCapabilities(item.value).canPrevious);
  const canNext = computed(() => !!item.value && sourceCapabilities(item.value).canNext);
  const intentId = ref(0);
  const preparingSource = ref<MediaSource | null>(null);
  const startErrors = shallowReactive(new Map<MediaSource, string>());
  let preparation: AbortController | null = null;

  const adapters = shallowReactive(new Map<MediaSource, MediaAdapter>());
  const sourceMemory = shallowReactive(new Map<MediaSource, SourceMemory>());
  const initializing = shallowReactive(new Set<MediaSource>());
  const initializations = new Map<
    MediaSource,
    { controller: AbortController; task: Promise<MediaItem | null> }
  >();
  const standbyNavigation = shallowReactive(
    new Map<
      MediaSource,
      {
        request: AbortController;
        direction: 'previous' | 'next';
      }
    >(),
  );
  const standbyErrors = shallowReactive(
    new Map<MediaSource, { code: string; direction: 'previous' | 'next' }>(),
  );
  const saved = shallowRef<StoredMemory>({});
  let storage: ScopedStorage | null = null;
  let memoryWrite: Promise<void> = Promise.resolve();
  let memoryTimer: ReturnType<typeof setTimeout> | undefined;
  let memoryDirty = false;
  let audio: AudioEngine | null = null;
  let controller: AbortController | null = null;
  let navigation: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pausedByUser = false;
  let attempt = 0;
  let engineGeneration = -1;
  let expiresAt: string | null | undefined;
  let reportedPlaying = false;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const navigationError = ref<string | undefined>();
  const navigationPending = ref<'previous' | 'next' | null>(null);
  const navigationDirection = ref<'previous' | 'next'>('next');

  function clearWatchdog() {
    if (watchdog !== undefined) clearTimeout(watchdog);
    watchdog = undefined;
  }
  function armWatchdog(ms: number, intent = intentId.value) {
    clearWatchdog();
    watchdog = setTimeout(() => {
      if (intent !== intentId.value || pausedByUser) return;
      controller?.abort();
      fail('timeout');
    }, ms);
  }
  function validEvent(generation: number) {
    return generation === engineGeneration && !!item.value;
  }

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

  function registerAdapter(source: MediaSource, adapter: MediaAdapter): void {
    adapters.set(source, adapter);
  }

  function remember(target: MediaItem, position: number, duration: number | null): void {
    const entry = {
      item: target,
      positionMs: target.live ? 0 : position,
      durationMs: target.live ? null : duration,
    };
    const previous = sourceMemory.get(target.source);
    if (
      previous?.item === target &&
      previous.positionMs === entry.positionMs &&
      previous.durationMs === entry.durationMs
    )
      return;
    sourceMemory.set(target.source, entry);
    saved.value = { ...saved.value, [target.source]: entry };
    memoryDirty = true;
    if (storage && memoryTimer === undefined) {
      memoryTimer = setTimeout(() => void flushMemory().catch(() => {}), MEMORY_WRITE_MS);
    }
  }

  function rememberDaily(day: number, id: string) {
    if (saved.value.daily?.day === day && saved.value.daily.id === id) return;
    saved.value = { ...saved.value, daily: { day, id } };
    memoryDirty = true;
    void flushMemory().catch(() => {});
  }

  function rememberCurrent(): void {
    if (item.value) remember(item.value, positionMs.value, durationMs.value);
  }

  function flushMemory(): Promise<void> {
    clearTimeout(memoryTimer);
    memoryTimer = undefined;
    if (!memoryDirty || !storage) return memoryWrite;
    const target = storage;
    const value = saved.value;
    memoryDirty = false;
    memoryWrite = memoryWrite.catch(() => {}).then(() => target.setJson(MEMORY_KEY, value));
    return memoryWrite;
  }

  function readMemory(target: ScopedStorage): Promise<StoredMemory | null> {
    return target.getJson<StoredMemory>(MEMORY_KEY);
  }

  function restoreMemory(target: ScopedStorage | null, value?: StoredMemory | null): void {
    for (const source of ['music', 'radio'] as const) clearStart(source);
    stop();
    clearTimeout(memoryTimer);
    memoryTimer = undefined;
    memoryDirty = false;
    sourceMemory.clear();
    const restored: StoredMemory = {};
    storage = target;
    for (const source of ['music', 'radio'] as const) {
      const entry = value?.[source];
      if (
        entry?.item?.source !== source ||
        typeof entry.item.id !== 'string' ||
        !entry.item.id ||
        typeof entry.item.title !== 'string' ||
        !entry.item.title.trim()
      )
        continue;
      restored[source] = {
        item: { ...entry.item, live: source === 'radio' },
        durationMs: source === 'music' ? knownDuration(entry.durationMs) : null,
        positionMs:
          source === 'music' && Number.isFinite(entry.positionMs)
            ? Math.max(0, entry.positionMs)
            : 0,
      };
    }
    if (
      value?.daily &&
      Number.isSafeInteger(value.daily.day) &&
      typeof value.daily.id === 'string'
    ) {
      restored.daily = { day: value.daily.day, id: value.daily.id };
    }
    saved.value = restored;
    for (const adapter of adapters.values()) adapter.onScopeChanged?.();
  }

  function select(target: MediaItem): void {
    const previous = saved.value[target.source];
    const sameItem = previous?.item.id === target.id;
    const duration = knownDuration(target.durationMs) ?? (sameItem ? previous.durationMs : null);
    const position =
      sameItem && previous.positionMs < (duration ?? Infinity) ? previous.positionMs : 0;
    remember(target, position, duration);
    adapters.get(target.source)?.onSelected?.(target);
  }

  function cancelInitialization(source: MediaSource): void {
    initializations.get(source)?.controller.abort();
    initializations.delete(source);
    initializing.delete(source);
  }

  function initializeSource(source: MediaSource, retry = false): Promise<MediaItem | null> {
    const selected = sourceMemory.get(source)?.item;
    if (selected) return Promise.resolve(selected);
    const existing = initializations.get(source);
    if (existing) return existing.task;
    const adapter = adapters.get(source);
    if (!adapter?.prepareStart || (!retry && startErrors.has(source))) return Promise.resolve(null);
    const controller = new AbortController();
    const { signal } = controller;
    initializing.add(source);
    startErrors.delete(source);
    const timer = setTimeout(() => {
      startErrors.set(source, 'timeout');
      controller.abort();
    }, 20_000);
    const task = (async () => {
      try {
        const candidate = await abortable(
          Promise.resolve(adapter.prepareStart?.(signal, saved.value[source]?.item)),
          signal,
        );
        if (signal.aborted) return null;
        if (candidate?.source !== source) {
          if (saved.value[source]) {
            saved.value = { ...saved.value, [source]: undefined };
            memoryDirty = true;
          }
          startErrors.set(source, 'no_media');
          return null;
        }
        select(candidate);
        return candidate;
      } catch (error) {
        if (!signal.aborted) startErrors.set(source, errorCodeOf(error));
        return null;
      }
    })().finally(() => {
      clearTimeout(timer);
      if (initializations.get(source)?.controller === controller) {
        initializations.delete(source);
        initializing.delete(source);
      }
    });
    initializations.set(source, { controller, task });
    return task;
  }

  function sourceCapabilities(target: MediaItem) {
    const adapter = adapters.get(target.source);
    return (
      adapter?.capabilities?.(target) ?? {
        canPrevious: !!adapter?.previous,
        canNext: !!adapter?.next,
      }
    );
  }

  async function navigateSource(
    source: MediaSource,
    direction: 'previous' | 'next',
  ): Promise<void> {
    if (item.value?.source === source) return navigate(direction);
    const current = sourceMemory.get(source)?.item;
    if (
      !current ||
      !sourceCapabilities(current)[direction === 'previous' ? 'canPrevious' : 'canNext']
    )
      return;
    const adapter = adapters.get(source);
    const pick = adapter?.[direction];
    if (!pick) return;
    standbyNavigation.get(source)?.request.abort();
    const request = new AbortController();
    standbyNavigation.set(source, { request, direction });
    standbyErrors.delete(source);
    const timer = setTimeout(() => {
      standbyErrors.set(source, { code: 'navigation_failed', direction });
      request.abort();
    }, 20_000);
    try {
      const candidate = await abortable(
        pick.call(adapter, current, request.signal),
        request.signal,
      );
      if (request.signal.aborted) return;
      if (candidate?.source === source) select(candidate);
      else standbyErrors.set(source, { code: 'navigation_unavailable', direction });
    } catch {
      if (!request.signal.aborted)
        standbyErrors.set(source, { code: 'navigation_failed', direction });
    } finally {
      clearTimeout(timer);
      if (standbyNavigation.get(source)?.request === request) standbyNavigation.delete(source);
    }
  }

  function clearRetry(): void {
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    retryTimer = undefined;
  }

  function ensureEngine(): AudioEngine {
    if (audio) return audio;
    audio = engineFactory({
      onBuffering: (generation) => {
        if (!validEvent(generation) || pausedByUser || phase.value !== 'playing') return;
        phase.value = 'buffering';
        armWatchdog(15_000);
      },
      onPlaying: (generation) => {
        const current = item.value;
        if (!current || !validEvent(generation) || pausedByUser || phase.value !== 'buffering')
          return;
        clearWatchdog();
        phase.value = 'playing';
        errorCode.value = undefined;
        if (!reportedPlaying) {
          reportedPlaying = true;
          adapters.get(current.source)?.onPlaying?.(current);
        }
      },
      onPaused: (generation) => {
        if (validEvent(generation) && (phase.value === 'playing' || phase.value === 'buffering')) {
          clearWatchdog();
          phase.value = 'paused';
        }
      },
      onTime: (position, duration, generation) => {
        if (!validEvent(generation) || item.value?.live) return;
        if (Number.isFinite(position)) positionMs.value = Math.max(0, position);
        durationMs.value = knownDuration(duration) ?? knownDuration(item.value?.durationMs);
        rememberCurrent();
      },
      onEnded: (generation) => {
        if (
          validEvent(generation) &&
          !pausedByUser &&
          (phase.value === 'playing' || phase.value === 'buffering')
        )
          void handleEnded();
      },
      onError: (generation) => {
        if (
          !validEvent(generation) ||
          pausedByUser ||
          !['buffering', 'playing'].includes(phase.value)
        )
          return;
        fail('media_error');
      },
      onVolume: (value, isMuted, generation) => {
        if (!validEvent(generation) || !Number.isFinite(value)) return;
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

  function resetState(target: MediaItem | null): void {
    item.value = target;
    phase.value = target ? 'resolving' : 'idle';
    errorCode.value = undefined;
    const memory = target ? sourceMemory.get(target.source) : undefined;
    positionMs.value = memory?.positionMs ?? 0;
    durationMs.value = memory?.durationMs ?? null;
    seekable.value = false;
    navigationError.value = undefined;
  }

  function scheduleRetry(target: MediaItem, attempt: number): void {
    clearWatchdog();
    engineGeneration = -1;
    controller?.abort();
    audio?.stop();
    phase.value = 'retrying';
    errorCode.value = undefined;
    clearRetry();
    const intent = intentId.value;
    retryTimer = setTimeout(
      () => {
        retryTimer = undefined;
        const current = item.value;
        if (!current || current.id !== target.id || current.source !== target.source) return;
        if (pausedByUser || intent !== intentId.value) return;
        void startPlayback(target, attempt);
      },
      RETRY_DELAYS[Math.min(attempt - 1, RETRY_DELAYS.length - 1)],
    );
  }

  function fail(code: string): void {
    clearWatchdog();
    const current = item.value;
    if (
      current &&
      current.live &&
      ![
        'autoplay_blocked',
        'unsupported_source',
        'hls_unsupported',
        'playlist_unsupported',
      ].includes(code) &&
      !pausedByUser &&
      attempt < MAX_RETRIES
    ) {
      attempt += 1;
      audio?.pause();
      scheduleRetry(current, attempt);
      return;
    }
    engineGeneration = -1;
    controller?.abort();
    audio?.stop();
    phase.value = 'error';
    errorCode.value = code;
  }

  async function startPlayback(target: MediaItem, nextAttempt = 0): Promise<void> {
    rememberCurrent();
    cancelInitialization(target.source);
    standbyNavigation.get(target.source)?.request.abort();
    standbyErrors.delete(target.source);
    select(target);
    const intent = ++intentId.value;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    navigation?.abort();
    navigation = null;
    navigationPending.value = null;
    clearRetry();
    clearWatchdog();
    engineGeneration = -1;
    audio?.stop();
    pausedByUser = false;
    attempt = nextAttempt;
    expiresAt = null;
    reportedPlaying = false;
    const adapter = adapters.get(target.source);
    startErrors.delete(target.source);
    resetState(target);
    if (!adapter) {
      fail('unsupported_source');
      return;
    }
    armWatchdog(20_000, intent);

    try {
      let resolved = await abortable(adapter.resolve(target, signal), signal);
      if (intent !== intentId.value || signal.aborted) return;
      // 只剩很短有效期时重新解析一次；仍过期就按失败处理，避免反复请求。
      if (isExpiringSoon(resolved.expiresAt)) {
        resolved = await abortable(adapter.resolve(target, signal), signal);
        if (intent !== intentId.value || signal.aborted) return;
      }
      if (isExpiringSoon(resolved.expiresAt))
        throw Object.assign(new Error('source_expired'), { code: 'source_expired' });
      expiresAt = resolved.expiresAt;
      seekable.value = !target.live && resolved.seekable;
      const engine = ensureEngine();
      engineGeneration = intent;
      engine.load(resolved.url, intent);
      if (seekable.value && positionMs.value > 0) engine.seek(positionMs.value);
      if (!seekable.value && positionMs.value) {
        positionMs.value = 0;
        rememberCurrent();
      }
      if (pausedByUser) {
        engine.pause();
        return;
      }
      phase.value = 'buffering';
      armWatchdog(12_000, intent);
      await abortable(engine.play(), signal);
    } catch (error) {
      if (intent !== intentId.value || signal.aborted) return;
      clearWatchdog();
      if (isAutoplayBlocked(error)) {
        audio?.pause();
        phase.value = 'paused';
        errorCode.value = 'autoplay_blocked';
        return;
      }
      fail(errorCodeOf(error));
    }
  }

  /** 显式播放（用户手势），可立即切源。 */
  async function play(target: MediaItem): Promise<void> {
    cancelStart();
    await startPlayback(target);
  }

  function cancelStart(source?: MediaSource): void {
    if (source && source !== preparingSource.value) return;
    preparation?.abort();
    preparation = null;
    preparingSource.value = null;
  }

  function clearStart(source: MediaSource): void {
    cancelStart(source);
    cancelInitialization(source);
    standbyNavigation.get(source)?.request.abort();
    standbyNavigation.delete(source);
    standbyErrors.delete(source);
    startErrors.delete(source);
  }

  async function toggleSource(source: MediaSource): Promise<void> {
    if (preparingSource.value === source) return cancelStart(source);
    cancelStart();
    if (item.value?.source === source) return toggle();

    standbyNavigation.get(source)?.request.abort();
    const selected = sourceMemory.get(source)?.item;
    if (selected) return startPlayback(selected);

    navigation?.abort();
    const pending = initializations.get(source)?.task;
    const job = new AbortController();
    preparation = job;
    preparingSource.value = source;
    startErrors.delete(source);
    const timer = setTimeout(() => {
      startErrors.set(source, 'timeout');
      job.abort();
    }, 20_000);
    try {
      const target = await abortable(
        pending ??
          Promise.resolve(
            adapters.get(source)?.prepareStart?.(job.signal, saved.value[source]?.item),
          ),
        job.signal,
      );
      if (job.signal.aborted || preparation !== job) return;
      if (target?.source === source) {
        cancelStart(source);
        await startPlayback(target);
      } else if (!startErrors.has(source)) startErrors.set(source, 'no_media');
    } catch (error) {
      if (!job.signal.aborted) startErrors.set(source, errorCodeOf(error));
    } finally {
      clearTimeout(timer);
      if (preparation === job) cancelStart(source);
    }
  }

  function pause(): void {
    cancelStart();
    pausedByUser = true;
    intentId.value++;
    controller?.abort();
    navigation?.abort();
    navigation = null;
    navigationPending.value = null;
    clearRetry();
    clearWatchdog();
    audio?.pause();
    if (item.value) phase.value = 'paused';
    rememberCurrent();
  }

  async function resume(): Promise<void> {
    const current = item.value;
    if (!current || ['playing', 'buffering', 'resolving', 'retrying'].includes(phase.value)) return;
    cancelStart();
    if (current.live || !audio?.hasSource || phase.value === 'error' || isExpiringSoon(expiresAt)) {
      await startPlayback(current);
      return;
    }
    const intent = ++intentId.value;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    navigation?.abort();
    navigation = null;
    navigationPending.value = null;
    pausedByUser = false;
    errorCode.value = undefined;
    phase.value = 'buffering';
    armWatchdog(12_000, intent);
    try {
      await abortable(audio.play(), signal);
    } catch (error) {
      if (intent !== intentId.value || signal.aborted || pausedByUser) return;
      clearWatchdog();
      if (isAutoplayBlocked(error)) {
        phase.value = 'paused';
        errorCode.value = 'autoplay_blocked';
      } else fail(errorCodeOf(error));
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
    rememberCurrent();
    cancelStart();
    intentId.value++;
    controller?.abort();
    controller = null;
    navigation?.abort();
    navigation = null;
    navigationPending.value = null;
    clearRetry();
    clearWatchdog();
    engineGeneration = -1;
    pausedByUser = false;
    audio?.stop();
    resetState(null);
  }

  async function navigate(direction: 'previous' | 'next', ended = false): Promise<void> {
    const current = item.value;
    if (!current || (!ended && !(direction === 'next' ? canNext.value : canPrevious.value))) return;
    if (ended && preparation) return;
    if (!ended) cancelStart();
    const adapter = adapters.get(current.source);
    const pick = ended
      ? (adapter?.onEnded ?? adapter?.next)
      : direction === 'next'
        ? adapter?.next
        : adapter?.previous;
    if (!adapter || !pick) {
      if (ended) phase.value = 'paused';
      return;
    }
    navigation?.abort();
    const request = new AbortController();
    navigation = request;
    navigationPending.value = direction;
    navigationDirection.value = direction;
    const intent = intentId.value;
    navigationError.value = undefined;
    const valid = () =>
      !request.signal.aborted &&
      navigation === request &&
      intent === intentId.value &&
      item.value?.source === current.source &&
      item.value.id === current.id;
    const timer = setTimeout(() => {
      if (valid()) {
        navigationError.value = 'navigation_failed';
        request.abort();
      }
    }, 20_000);
    try {
      const target = await abortable(
        Promise.resolve(pick.call(adapter, current, request.signal)),
        request.signal,
      );
      if (!valid()) return;
      if (target) await startPlayback(target);
      else if (ended) phase.value = 'paused';
      else navigationError.value = 'navigation_unavailable';
    } catch {
      if (!valid()) return;
      if (ended) fail('playback_failed');
      else navigationError.value = 'navigation_failed';
    } finally {
      clearTimeout(timer);
      if (navigation === request) {
        navigation = null;
        navigationPending.value = null;
      }
    }
  }

  async function handleEnded(): Promise<void> {
    clearWatchdog();
    phase.value = 'paused';
    positionMs.value = 0;
    rememberCurrent();
    await navigate('next', true);
  }

  const next = () => navigate('next');
  const previous = () => navigate('previous');

  function seek(position: number): void {
    if (!Number.isFinite(position) || !item.value || !seekable.value || item.value.live) return;
    const limit = durationMs.value ?? Number.POSITIVE_INFINITY;
    const target = Math.min(Math.max(0, position), limit);
    positionMs.value = target;
    audio?.seek(target);
    rememberCurrent();
  }

  function setVolume(value: number): void {
    if (!Number.isFinite(value)) return;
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
    () => [item.value, positionMs.value, durationMs.value, seekable.value] as const,
    ([current, position, duration, canSeek]) =>
      syncMediaPosition(current, canSeek, position, duration),
  );

  watch(
    () => [intentId.value, errorCode.value] as const,
    ([intent, code]) => {
      if (!code || !item.value || pausedByUser) return;
      showToast(mediaErrorMessage(item.value.source, code, defaultT), {
        kind: 'error',
        key: `media-${intent}`,
      });
    },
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
    navigationError,
    navigationPending,
    navigationDirection,
    canPrevious,
    canNext,
    snapshot,
    active,
    preparingSource,
    startErrors,
    clearStart,
    toggleSource,
    registerAdapter,
    sourceMemory,
    rememberDaily,
    dailyBookmark: computed(() => saved.value.daily),
    rememberedSource: (source: MediaSource) => saved.value[source],
    initializing,
    initializeSource,
    sourceCapabilities,
    standbyNavigation,
    standbyErrors,
    navigateSource,
    readMemory,
    restoreMemory,
    flushMemory,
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
