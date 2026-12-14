import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import {
  dayDelta,
  formatDayDelta,
  formatDifference,
  formatOffset,
  readZone,
} from './clockFormatter';

const instant = new Date('2026-12-14T08:32:08Z');

it.each([
  { zone: 'Asia/Shanghai', time: '16:32:08', offset: 'UTC+08:00' },
  { zone: 'Asia/Tokyo', time: '17:32:08', offset: 'UTC+09:00' },
  { zone: 'Asia/Kolkata', time: '14:02:08', offset: 'UTC+05:30' },
  { zone: 'Asia/Kathmandu', time: '14:17:08', offset: 'UTC+05:45' },
  { zone: 'Europe/London', time: '08:32:08', offset: 'UTC+00:00' },
  { zone: 'America/New_York', time: '03:32:08', offset: 'UTC-05:00' },
  { zone: 'America/Los_Angeles', time: '00:32:08', offset: 'UTC-08:00' },
  { zone: 'Australia/Sydney', time: '19:32:08', offset: 'UTC+11:00' },
  { zone: 'UTC', time: '08:32:08', offset: 'UTC+00:00' },
])('reads $zone at one instant', ({ zone, time, offset }) => {
  const reading = readZone(instant, zone, 'zh-CN');
  expect(reading.time).toBe(time);
  expect(reading.offset).toBe(offset);
});

it('follows daylight saving time instead of a fixed offset', () => {
  const summer = new Date('2026-07-01T12:00:00Z');
  expect(readZone(summer, 'America/New_York', 'en-US').offset).toBe('UTC-04:00');
  expect(readZone(summer, 'Europe/London', 'en-US').offset).toBe('UTC+01:00');
  expect(readZone(instant, 'America/New_York', 'en-US').offset).toBe('UTC-05:00');
  expect(readZone(instant, 'Europe/London', 'en-US').offset).toBe('UTC+00:00');
});

it('formats the local calendar date for both locale families', () => {
  expect(readZone(instant, 'Asia/Shanghai', 'zh-CN').date).toBe('12月14日 星期一');
  expect(readZone(instant, 'Asia/Shanghai', 'en-US').date).toBe('Mon, Dec 14');
});

it('falls back to UTC for an unusable zone instead of throwing', () => {
  const reading = readZone(instant, 'Not/AZone', 'en-US');
  expect(reading.time).toBe('08:32:08');
  expect(reading.offset).toBe('UTC+00:00');
});

it('compares calendar days rather than UTC offsets', () => {
  // 上海已经是 15 日早上，纽约还在 14 日傍晚。
  const late = new Date('2026-12-14T23:30:00Z');
  const shanghai = readZone(late, 'Asia/Shanghai', 'zh-CN');
  const newYork = readZone(late, 'America/New_York', 'zh-CN');
  const tokyo = readZone(late, 'Asia/Tokyo', 'zh-CN');
  expect(shanghai.date).toBe('12月15日 星期二');
  expect(newYork.date).toBe('12月14日 星期一');
  expect(dayDelta(shanghai, newYork)).toBe(-1);
  expect(dayDelta(shanghai, tokyo)).toBe(0);
  expect(dayDelta(newYork, shanghai)).toBe(1);
});

it('handles month and year boundaries', () => {
  const newYear = new Date('2026-12-31T20:00:00Z');
  const auckland = readZone(newYear, 'Pacific/Auckland', 'zh-CN');
  const losAngeles = readZone(newYear, 'America/Los_Angeles', 'zh-CN');
  expect(auckland.year).toBe(2027);
  expect(auckland.month).toBe(1);
  expect(losAngeles.year).toBe(2026);
  expect(losAngeles.month).toBe(12);
  expect(dayDelta(losAngeles, auckland)).toBe(1);
});

it('marks daytime from the local hour only', () => {
  expect(readZone(instant, 'Asia/Tokyo', 'en-US').daytime).toBe(true);
  expect(readZone(instant, 'America/New_York', 'en-US').daytime).toBe(false);
});

it('pads offsets with a quarter-hour component', () => {
  expect(formatOffset(0)).toBe('UTC+00:00');
  expect(formatOffset(345)).toBe('UTC+05:45');
  expect(formatOffset(-570)).toBe('UTC-09:30');
  expect(formatOffset(-720)).toBe('UTC-12:00');
});

it('describes the difference from local time', () => {
  expect(formatDifference(0, defaultT)).toBe('与本地相同');
  expect(formatDifference(60, defaultT)).toBe('+1 小时');
  expect(formatDifference(-480, defaultT)).toBe('-8 小时');
  expect(formatDifference(90, defaultT)).toBe('+1 小时 30 分');
  expect(formatDifference(-45, defaultT)).toBe('-45 分钟');
});

it('describes the calendar day difference', () => {
  expect(formatDayDelta(0, defaultT)).toBe('今天');
  expect(formatDayDelta(1, defaultT)).toBe('明天');
  expect(formatDayDelta(-1, defaultT)).toBe('昨天');
  expect(formatDayDelta(2, defaultT)).toBe('2 天后');
  expect(formatDayDelta(-3, defaultT)).toBe('3 天前');
});
