import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue';
import { addCalendarDays, calendarDateKey } from '../calendarDates';
import { createHolidayRepository, resolveHolidayData } from './holiday.repository';
import type { HolidayEvent, HolidayRepositoryState } from './types';

const state = shallowRef<HolidayRepositoryState>();
const repository = createHolidayRepository({
  onChange: (next) => {
    state.value = next;
  },
});
state.value = repository.getState();

const schedule = computed(() => {
  const snapshots = state.value?.snapshots ?? [];
  const resolved = resolveHolidayData(snapshots);
  const days = new Map<string, HolidayEvent>();
  for (const event of resolved.events) {
    const [year, month, day] = event.date.split('-').map(Number);
    for (
      let date = new Date(year!, month! - 1, day!), key: string = event.date;
      key < event.endDate!;
      date = addCalendarDays(date, 1), key = calendarDateKey(date)
    ) {
      days.set(key, event);
    }
  }
  return { days, coverage: resolved.coverage };
});

export function useCalendarHolidays(year: () => number, active: () => boolean) {
  function refresh(): void {
    if (active()) void repository.refresh(year());
  }

  watch([year, active], refresh);
  onMounted(() => {
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    refresh();
  });
  onUnmounted(() => {
    window.removeEventListener('focus', refresh);
    window.removeEventListener('online', refresh);
  });
  return { schedule, loading: computed(() => state.value?.loading ?? false) };
}
