import { effectiveTimeZone } from '@/shared/time/timeZones';

const ISO_DATE =
  /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2}))?$/;
const WALL_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const OFFSET_SAMPLE_DISTANCE = 36 * 60 * 60 * 1000;

function wallTimeAsUtc(value: string): number {
  if (value.startsWith('0000-')) return NaN;
  const ms = Date.parse(value + 'Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value) ? ms : NaN;
}

/** 旧日历生成的纯日期沿用原有的 UTC 零点语义。 */
export function parseTargetDate(value: unknown): number {
  if (typeof value !== 'string') return NaN;
  const parts = ISO_DATE.exec(value);
  if (!parts || !Number.isFinite(wallTimeAsUtc(`${parts[1]}T${parts[2] ?? '00:00'}`))) return NaN;
  return Date.parse(value);
}

function zonedFormatter(timeZone?: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: effectiveTimeZone(timeZone),
    calendar: 'gregory',
    numberingSystem: 'latn',
    era: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

function zonedWallTime(ms: number, formatter: Intl.DateTimeFormat): string {
  const parts = formatter.formatToParts(ms);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  if (read('era') !== 'AD') return '';
  return `${read('year')?.padStart(4, '0')}-${read('month')}-${read('day')}T${read('hour')}:${read('minute')}:${read('second')}`;
}

export function dateTimeInputValue(value: unknown, timeZone?: string): string {
  const ms = parseTargetDate(value);
  if (!Number.isFinite(ms)) return '';
  return zonedWallTime(ms, zonedFormatter(timeZone)).slice(0, -3);
}

export function dateTimeInputIso(value: string, timeZone?: string): string | null {
  if (!WALL_MINUTE.test(value)) return null;
  const wallMs = wallTimeAsUtc(value);
  if (!Number.isFinite(wallMs)) return null;

  const formatter = zonedFormatter(timeZone);
  const wallTime = `${value}:00`;
  let earliest = Infinity;
  // 用转换前后的偏移量构造候选时刻。回转可排除夏令时跳过的时间，重叠时取较早的时刻。
  for (const sample of [wallMs - OFFSET_SAMPLE_DISTANCE, wallMs, wallMs + OFFSET_SAMPLE_DISTANCE]) {
    const sampleTime = zonedWallTime(sample, formatter);
    if (!sampleTime) continue;
    const candidate = wallMs - (wallTimeAsUtc(sampleTime) - sample);
    if (Number.isFinite(candidate) && zonedWallTime(candidate, formatter) === wallTime) {
      earliest = Math.min(earliest, candidate);
    }
  }
  return Number.isFinite(earliest) ? new Date(earliest).toISOString() : null;
}
