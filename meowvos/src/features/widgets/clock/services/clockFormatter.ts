import type { Translate } from '@/i18n';
import { supportedTimeZone } from '@/shared/time/timeZones';
import type { ZoneReading } from '../types';

/**
 * 时区时间计算。
 *
 * 全部结果来自 `Intl.DateTimeFormat.formatToParts`：不手算小时加减，
 * 也不缓存偏移量——夏令时会在运行期间改变它，只能按「此刻」现算。
 */

const numericFormatters = new Map<string, Intl.DateTimeFormat>();
const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

const CJK_LOCALE = /^(zh|ja|ko)\b/i;
const OFFSET_NAME = /^GMT(?:([+-])(\d{1,2})(?::(\d{2}))?)?$/;

/** 校验后的时区；空值或无效值退回 UTC，避免格式化器抛错。 */
export function clockZone(zone?: string | null): string {
  return supportedTimeZone(zone) ?? 'UTC';
}

function cached(
  cache: Map<string, Intl.DateTimeFormat>,
  key: string,
  create: () => Intl.DateTimeFormat,
): Intl.DateTimeFormat {
  const existing = cache.get(key);
  if (existing) return existing;
  const formatter = create();
  cache.set(key, formatter);
  return formatter;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

interface NumericParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function numericParts(date: Date, zone: string): NumericParts {
  const formatter = cached(
    numericFormatters,
    zone,
    () =>
      new Intl.DateTimeFormat('en', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
  );
  const values: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const { type, value } of formatter.formatToParts(date)) {
    if (type !== 'literal') values[type] = value;
  }
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    // 个别引擎在 h23 下仍返回 24 点。
    hour: Number(values.hour) % 24,
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function dateText(date: Date, zone: string, locale: string): string {
  const cjk = CJK_LOCALE.test(locale);
  const formatter = cached(
    dateFormatters,
    `${cjk ? 'cjk' : 'latin'}|${locale}|${zone}`,
    () =>
      new Intl.DateTimeFormat(
        locale,
        cjk
          ? { timeZone: zone, month: 'long', day: 'numeric', weekday: 'long' }
          : { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric' },
      ),
  );
  const parts = formatter.formatToParts(date);
  // 中文「12月14日星期一」需要自己补一个空格；西文格式本身已带「Mon, Dec 14」。
  return parts
    .map((part, index) => {
      const previous = parts[index - 1]?.value ?? '';
      return part.type === 'weekday' && index > 0 && !/[\s\p{P}]$/u.test(previous)
        ? ` ${part.value}`
        : part.value;
    })
    .join('');
}

function offsetFromName(name: string): number | undefined {
  const match = OFFSET_NAME.exec(name);
  if (!match) return undefined;
  const [, sign, hours, minutes] = match;
  if (!sign) return 0;
  const total = Number(hours) * 60 + Number(minutes ?? 0);
  return sign === '-' ? -total : total;
}

function offsetMinutes(date: Date, zone: string): number {
  const formatter = cached(
    offsetFormatters,
    zone,
    () => new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' }),
  );
  const name = formatter.formatToParts(date).find(({ type }) => type === 'timeZoneName')?.value;
  const parsed = name ? offsetFromName(name) : undefined;
  if (parsed !== undefined) return parsed;

  // `longOffset` 不可用时，用同一时刻的墙上时间反推偏移。
  const parts = numericParts(date, zone);
  const wallClock = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return Math.round((wallClock - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
}

/** `480` → `UTC+08:00`。 */
export function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  return `UTC${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
}

/** 指定时区在同一时刻的完整读数。 */
export function readZone(date: Date, timeZone: string, locale: string): ZoneReading {
  const zone = clockZone(timeZone);
  const parts = numericParts(date, zone);
  const minutes = offsetMinutes(date, zone);
  return {
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
    time: `${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`,
    year: parts.year,
    month: parts.month,
    day: parts.day,
    date: dateText(date, zone, locale),
    offset: formatOffset(minutes),
    offsetMinutes: minutes,
    daytime: parts.hour >= 6 && parts.hour < 18,
  };
}

type CalendarDay = Pick<ZoneReading, 'year' | 'month' | 'day'>;

/**
 * 表盘指针角度。
 *
 * `ClockFace` 接收的是旋转角度而不是时间数值：小时针随分钟、秒连续前进，
 * 分针随秒前进，否则整点时指针会「跳」。
 */
export function clockHands(reading: Pick<ZoneReading, 'hour' | 'minute' | 'second'>): {
  hour: number;
  minute: number;
  second: number;
} {
  return {
    hour: (reading.hour % 12) * 30 + reading.minute * 0.5 + reading.second / 120,
    minute: reading.minute * 6 + reading.second * 0.1,
    second: reading.second * 6,
  };
}

/**
 * 两个时区的当地日历日期差。
 *
 * 只比较日历字段，不由 UTC 偏移反推：偏移差相同的一天里，
 * 日期可能已经跨过去了。
 */
export function dayDelta(from: CalendarDay, to: CalendarDay): number {
  const start = Date.UTC(from.year, from.month - 1, from.day);
  const end = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((end - start) / 86_400_000);
}

/** 时差文案：`+1 小时`、`-5 小时 30 分`、`与本地相同`。 */
export function formatDifference(minutes: number, t: Translate): string {
  if (!minutes) return t('clockApp.diffSame');
  const sign = minutes > 0 ? '+' : '-';
  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const rest = absolute % 60;
  if (hours && rest) return t('clockApp.diffHoursMinutes', { sign, hours, minutes: rest });
  if (hours) return t('clockApp.diffHours', { sign, hours });
  return t('clockApp.diffMinutes', { sign, minutes: rest });
}

/** 日期差文案：`今天`、`明天`、`昨天`、`2 天后`。 */
export function formatDayDelta(delta: number, t: Translate): string {
  if (delta === 0) return t('clockApp.today');
  if (delta === 1) return t('clockApp.tomorrow');
  if (delta === -1) return t('clockApp.yesterday');
  return delta > 0
    ? t('clockApp.daysLater', { count: delta })
    : t('clockApp.daysEarlier', { count: -delta });
}
