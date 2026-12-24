import type { WidgetConfig } from '@/domain/widget';
import { dateTimeInputIso, dateTimeInputValue, parseTargetDate } from '../runtime/dateTime';
import { calculateCountdown } from './countdownMath';

const day = 86400000;
type Options = Partial<WidgetConfig<'countdown'>>;
function wallDay(ms: number, zone?: string) {
  return Date.parse(dateTimeInputValue(new Date(ms).toISOString(), zone).slice(0, 10));
}

export function scheduledCountdown(
  target: number,
  now: number,
  options: Options = {},
  zone?: string,
) {
  const calendar = options.countMode === 'calendar';
  const repeat = options.repeat;
  let start = parseTargetDate(options.startedAt);
  let end = target;
  let days = 0;
  if (Number.isFinite(target) && (calendar || (repeat && repeat !== 'none'))) {
    const wall = dateTimeInputValue(new Date(target).toISOString(), zone);
    const anchor = Date.parse(wall.slice(0, 10));
    const today = wallDay(now, zone);
    days = (anchor - today) / day;
    if (repeat && repeat !== 'none' && (calendar ? days < 0 : now - target >= 1000)) {
      const base = new Date(anchor);
      const current = new Date(today);
      // 从原始日期推算每一期，避免月底截短或夏令时改变后续日期。
      function occurrence(index: number) {
        const date = new Date(anchor);
        if (repeat === 'weekly') date.setUTCDate(date.getUTCDate() + 7 * index);
        else {
          date.setUTCMonth(date.getUTCMonth() + index * (repeat === 'yearly' ? 12 : 1) + 1, 0);
          date.setUTCDate(Math.min(base.getUTCDate(), date.getUTCDate()));
        }
        const input = date.toISOString().slice(0, 10) + wall.slice(10);
        const iso = dateTimeInputIso(input, zone);
        return {
          ms: iso ? Date.parse(iso) + (((target % 60000) + 60000) % 60000) : NaN,
          days: (date.getTime() - today) / day,
        };
      }
      const years = current.getUTCFullYear() - base.getUTCFullYear();
      let index = Math.max(
        1,
        repeat === 'weekly'
          ? Math.floor(-days / 7)
          : repeat === 'yearly'
            ? years
            : years * 12 + current.getUTCMonth() - base.getUTCMonth(),
      );
      let next = occurrence(index);
      // 若本地时间在夏令时切换中不存在，跳到下一个有效周期。
      for (
        let i = 0;
        i < 3 && (!Number.isFinite(next.ms) || (calendar ? next.days < 0 : now - next.ms >= 1000));
        i++
      )
        next = occurrence(++index);
      end = next.ms;
      days = next.days;
      start = index === 1 ? target : occurrence(index - 1).ms;
      if (!Number.isFinite(start)) start = occurrence(index - 2).ms;
    }
  }
  const result = calculateCountdown(end, now);
  if (calendar && result.status !== 'invalid') {
    result.days = Math.abs(days);
    result.status = days === 0 ? 'reached' : days > 0 ? 'future' : 'past';
  }
  const duration = end - start;
  const progress =
    result.status === 'invalid'
      ? 0
      : result.status !== 'future'
        ? 1
        : duration > 0
          ? Math.max(0, (now - start) / duration)
          : 0;
  return { ...result, progress };
}
