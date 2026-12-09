export const MIN_CALENDAR_YEAR = 1900;
export const MAX_CALENDAR_YEAR = 2100;

export function cacheCalendarValue<K, V>(cache: Map<K, V>, key: K, value: V, limit: number): void {
  cache.set(key, value);
  if (cache.size > limit) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
}

export function calendarWeekdays(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(2024, 0, 1 + index)));
}

function isCalendarWeekend(date: Date): boolean {
  return date.getDay() === 0 || date.getDay() === 6;
}

export function calendarDateKey(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
}

export function calendarDayDistance(from: Date, to: Date): number {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return (day(to) - day(from)) / 86_400_000;
}

export function addCalendarDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

interface CalendarDay {
  date: Date;
  key: string;
  number: number;
  inMonth: boolean;
  weekend: boolean;
}

const monthCache = new Map<number, readonly CalendarDay[]>();

export function calendarMonth(date: Date): readonly CalendarDay[] {
  const year = date.getFullYear();
  const month = date.getMonth();
  const key = year * 12 + month;
  const cached = monthCache.get(key);
  if (cached) return cached;
  const first = new Date(year, month, 1);
  const leadingDays = (first.getDay() + 6) % 7;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const length = Math.ceil((leadingDays + lastDay) / 7) * 7;
  const days = Array.from({ length }, (_, index) => {
    const date = addCalendarDays(first, index - leadingDays);
    return {
      date,
      key: calendarDateKey(date),
      number: date.getDate(),
      inMonth: date.getMonth() === month,
      weekend: isCalendarWeekend(date),
    };
  });
  cacheCalendarValue(monthCache, key, days, 48);
  return days;
}

export function selectCalendarMonth(date: Date, year: number, monthIndex: number): Date {
  const last = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(date.getDate(), last));
}
