import { computed, onMounted, onScopeDispose, shallowRef } from 'vue';
import { dateInTimeZone, effectiveTimeZone } from '@/shared/time/timeZones';
import { previewDate } from '../runtime/previewDate';
import { calendarDateKey } from './calendarDates';

const clock = shallowRef(new Date());
let users = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function syncClock(): void {
  clearTimeout(timer);
  const now = Date.now();
  clock.value = new Date(now);
  // Align to the wall clock so minute-based offsets also update at local midnight.
  timer = setTimeout(syncClock, 60_000 - (now % 60_000));
}

export function useCalendarToday(timeZone: () => string | undefined, preview = false) {
  if (preview) return shallowRef(new Date(previewDate()));

  if (users === 0) clock.value = new Date();
  let subscribed = false;
  onMounted(() => {
    subscribed = true;
    if (users++ !== 0) return;
    window.addEventListener('focus', syncClock);
    window.addEventListener('pageshow', syncClock);
    document.addEventListener('visibilitychange', syncClock);
    syncClock();
  });
  onScopeDispose(() => {
    if (!subscribed || --users !== 0) return;
    clearTimeout(timer);
    window.removeEventListener('focus', syncClock);
    window.removeEventListener('pageshow', syncClock);
    document.removeEventListener('visibilitychange', syncClock);
  });
  return computed<Date>((previous) => {
    const next = dateInTimeZone(effectiveTimeZone(timeZone()), clock.value);
    return previous && calendarDateKey(next) === calendarDateKey(previous) ? previous : next;
  });
}
