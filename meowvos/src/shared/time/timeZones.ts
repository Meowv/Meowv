import type { Translate } from '@/i18n';

/**
 * 时区数据与解析。
 *
 * 设置页和时钟小组件共用这一份：列表顺序决定下拉里的推荐顺序，
 * 标签优先取 `common.timeZone.zone.*` 的中文名，缺条目时退回城市名。
 */

const commonZones = [
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Singapore',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Bangkok',
  'Asia/Jakarta',
  'Asia/Kuala_Lumpur',
  'Asia/Manila',
  'Asia/Riyadh',
  'Asia/Ho_Chi_Minh',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Moscow',
  'Europe/Rome',
  'Europe/Madrid',
  'Europe/Amsterdam',
  'Europe/Zurich',
  'Europe/Istanbul',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Vancouver',
  'America/Mexico_City',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Perth',
  'Pacific/Auckland',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Africa/Lagos',
];

export const timeZones = [
  ...new Set([
    'UTC',
    ...commonZones,
    ...(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []),
  ]),
];

/** 校验 IANA 时区名；空值或浏览器不认识的值返回 undefined。 */
export function supportedTimeZone(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: value });
    return value;
  } catch {
    return undefined;
  }
}

/** 浏览器当前时区；取不到时退回 UTC。 */
export function systemTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/**
 * 生效时区：偏好为空或无效时跟随系统。
 * 空字符串是「跟随系统」的约定值，不是错误值。
 */
export function effectiveTimeZone(preference?: string | null): string {
  return supportedTimeZone(preference) ?? systemTimeZone();
}

/** 城市名兜底：`America/New_York` → `New York`。 */
export function timeZoneCity(zone: string): string {
  if (zone === 'UTC') return 'UTC';
  return zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone;
}

export function timeZoneLabel(zone: string, t?: Translate): string {
  const fallback = timeZoneCity(zone);
  if (!t) return fallback;
  const key = `common.timeZone.zone.${zone}`;
  const label = t(key);
  return label === key ? fallback : label;
}

/**
 * 指定时区下的「当天」，构造成本地午夜的 Date。
 *
 * 日历按本地 Date 做月份运算，只把年月日换成目标时区的，跨时区时才不会高亮错一天。
 */
export function dateInTimeZone(zone: string, now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return new Date(read('year'), read('month') - 1, read('day'));
}
