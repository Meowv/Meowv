import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import type { MediaPhase, MediaSource } from '@/domain/media';
import { useMediaStore } from './store';

/** 音量是系统共享的，其余状态和操作只属于指定音源。 */
export function useMediaSource(source: MaybeRefOrGetter<MediaSource>) {
  const media = useMediaStore();
  const owns = computed(() => media.item?.source === toValue(source));
  const item = computed(() => (owns.value ? media.item : null));
  const phase = computed<MediaPhase>(() => (owns.value ? media.phase : 'idle'));
  const canPrevious = computed(() => owns.value && media.canPrevious);
  const canNext = computed(() => owns.value && media.canNext);
  const seekable = computed(() => owns.value && media.seekable && !item.value?.live);
  const positionMs = computed(() => (owns.value && !item.value?.live ? media.positionMs : 0));
  const durationMs = computed(() => (owns.value && !item.value?.live ? media.durationMs : null));
  const errorCode = computed(() => (owns.value ? media.errorCode : undefined));
  const navigationError = computed(() => (owns.value ? media.navigationError : undefined));
  return {
    navigationPending: computed(() => (owns.value ? media.navigationPending : null)),
    navigationDirection: computed(() => media.navigationDirection),
    owns,
    item,
    phase,
    canPrevious,
    canNext,
    seekable,
    positionMs,
    durationMs,
    errorCode,
    navigationError,
    busy: computed(() => ['resolving', 'buffering', 'retrying'].includes(phase.value)),
    toggle: () => (owns.value ? media.toggle() : Promise.resolve()),
    previous: () => (canPrevious.value ? media.previous() : Promise.resolve()),
    next: () => (canNext.value ? media.next() : Promise.resolve()),
    seek: (ms: number) => {
      if (seekable.value) media.seek(ms);
    },
  };
}
