export type { ClockCity } from '@/shared/time/timeZoneCities';

/** 用户保存的城市引用；数组顺序即展示顺序。 */
export interface WorldClockEntry {
  id: string;
  timezone: string;
}

/** 单个时区在同一时刻的读数。 */
export interface ZoneReading {
  hour: number;
  minute: number;
  second: number;
  /** `HH:mm:ss`，24 小时制。 */
  time: string;
  year: number;
  month: number;
  day: number;
  /** 跟随语言的日期与星期，如 `12月14日 星期一` / `Mon, Dec 14`。 */
  date: string;
  /** `UTC+09:00`。 */
  offset: string;
  offsetMinutes: number;
  /** 当地 6:00–18:00 视为白天；仅用于轻量标识，不是真实日出日落。 */
  daytime: boolean;
}

/** 城市卡片的完整读数。 */
export interface WorldClockReading extends ZoneReading {
  id: string;
  city: string;
  country: string;
  timezone: string;
  /** 与本地时间的偏移差（分钟），已包含夏令时。 */
  differenceMinutes: number;
  /** 时差文案，如 `+1 小时`。 */
  difference: string;
  /** 相对本地日历日期的天数差：1 为明天，-1 为昨天。 */
  dayDelta: number;
  /** 日期差文案，如 `明天`。 */
  dayLabel: string;
}

/** 本地时钟读数。 */
export interface LocalClockReading extends ZoneReading {
  /** IANA 时区标识，如 `Asia/Shanghai`。 */
  timezone: string;
  /** 跟随语言的时区名；缺少文案时回退为城市名。 */
  zoneLabel: string;
}
