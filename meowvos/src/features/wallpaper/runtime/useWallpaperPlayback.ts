import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { WallpaperEffects } from '@/domain/wallpaper';

export function useWallpaperPlayback(
  mode: () => WallpaperEffects['playback'],
  covered: () => boolean = () => false,
) {
  const hidden = ref(typeof document !== 'undefined' && document.hidden);
  const motion =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
  const reducedMotion = ref(motion?.matches ?? false);

  function refresh(): void {
    hidden.value = document.hidden;
    reducedMotion.value = motion?.matches ?? false;
  }

  onMounted(() => {
    refresh();
    document.addEventListener('visibilitychange', refresh);
    motion?.addEventListener?.('change', refresh);
  });
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', refresh);
    motion?.removeEventListener?.('change', refresh);
  });

  const canPlay = computed(
    () =>
      !reducedMotion.value &&
      (mode() === 'always' || (!hidden.value && (mode() !== 'performance' || !covered()))),
  );
  return { canPlay, reducedMotion };
}
