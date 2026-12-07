import { computed, onMounted, shallowRef, watch } from 'vue';
import { previewDate } from '../runtime/previewDate';

const now = shallowRef(new Date());
const sample = new Date(previewDate());
let subscribers = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function stopTimer(): void {
  clearTimeout(timer);
  timer = undefined;
}

function syncTime(): void {
  stopTimer();
  if (document.hidden) return;

  const current = new Date();
  now.value = current;
  timer = setTimeout(syncTime, 1000 - (current.getTime() % 1000));
}

export function useClockNow(isPreview: () => boolean | undefined) {
  onMounted(() => {
    watch(
      isPreview,
      (preview, _, onCleanup) => {
        if (preview) return;
        subscribers += 1;
        if (subscribers === 1) {
          document.addEventListener('visibilitychange', syncTime);
          window.addEventListener('pageshow', syncTime);
          syncTime();
        }

        onCleanup(() => {
          subscribers -= 1;
          if (subscribers === 0) {
            document.removeEventListener('visibilitychange', syncTime);
            window.removeEventListener('pageshow', syncTime);
            stopTimer();
          }
        });
      },
      { immediate: true },
    );
  });

  return computed(() => (isPreview() ? sample : now.value));
}
