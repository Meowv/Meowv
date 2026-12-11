import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue';
import type { MediaPhase, MediaSource } from '@/domain/media';
import { useMediaStore } from './store';

/** 运行态归全局会话所有，每个音源独立记住正在展示的资源。 */
export function useMediaSource(source: MaybeRefOrGetter<MediaSource>) {
  const media = useMediaStore();
  const type = computed(() => toValue(source));
  const owns = computed(() => media.item?.source === type.value);
  const item = computed(() => (owns.value ? media.item : null));
  const memory = computed(() => media.sourceMemory.get(type.value));
  const remembered = computed(() => memory.value ?? media.rememberedSource(type.value));
  const displayItem = computed(() => item.value ?? remembered.value?.item ?? null);
  const loading = computed(() => media.initializing.has(type.value));
  const startError = computed(() => media.startErrors.get(type.value));
  const phase = computed<MediaPhase>(() =>
    owns.value
      ? media.phase
      : media.preparingSource === type.value
        ? 'resolving'
        : startError.value
          ? 'error'
          : memory.value
            ? 'paused'
            : 'idle',
  );
  const capabilities = computed(() => {
    const selected = item.value ?? memory.value?.item;
    return selected ? media.sourceCapabilities(selected) : null;
  });
  const seekable = computed(() => owns.value && media.seekable && !item.value?.live);
  const positionMs = computed(() =>
    owns.value ? media.positionMs : (remembered.value?.positionMs ?? 0),
  );
  const durationMs = computed(() =>
    owns.value ? media.durationMs : (remembered.value?.durationMs ?? null),
  );
  const errorCode = computed(() => (owns.value ? media.errorCode : startError.value));

  return {
    navigationPending: computed(() =>
      owns.value
        ? media.navigationPending
        : (media.standbyNavigation.get(type.value)?.direction ?? null),
    ),
    navigationDirection: computed(() =>
      owns.value
        ? media.navigationDirection
        : (media.standbyErrors.get(type.value)?.direction ?? 'next'),
    ),
    owns,
    item,
    displayItem,
    phase,
    loading,
    initialLoadFailed: computed(() => !owns.value && !memory.value && !!startError.value),
    initialize: (enabled: () => boolean) => {
      watch(
        [type, enabled],
        ([source, enabled]) => {
          if (enabled) void media.initializeSource(source);
        },
        { immediate: true },
      );
    },
    retryInitialization: () => media.initializeSource(type.value, true),
    canPrevious: computed(() => capabilities.value?.canPrevious ?? false),
    canNext: computed(() => capabilities.value?.canNext ?? false),
    seekable,
    positionMs,
    durationMs,
    errorCode,
    navigationError: computed(() =>
      owns.value ? media.navigationError : media.standbyErrors.get(type.value)?.code,
    ),
    busy: computed(() => ['resolving', 'buffering', 'retrying'].includes(phase.value)),
    toggle: () => (owns.value ? media.toggle() : Promise.resolve()),
    toggleSource: () => media.toggleSource(type.value),
    previous: () => media.navigateSource(type.value, 'previous'),
    next: () => media.navigateSource(type.value, 'next'),
    seek: (ms: number) => {
      if (seekable.value) media.seek(ms);
    },
  };
}
