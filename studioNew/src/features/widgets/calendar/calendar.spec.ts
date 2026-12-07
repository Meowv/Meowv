import { expect, it } from 'vitest';
import { calendarEvents, lunarDate, lunarLabel } from './calendar';
import {
  addCalendarDays,
  calendarDateKey,
  calendarDayDistance,
  calendarMonth,
  selectCalendarMonth,
} from './calendarDates';

it('starts the visible month on Monday and clamps 31 January to leap day', () => {
  const february = selectCalendarMonth(new Date(2024, 0, 31), 2024, 1);
  expect(calendarDateKey(february)).toBe('2024-02-29');
  const days = calendarMonth(february);
  expect(days).toHaveLength(35);
  expect(days[0]?.key).toBe('2024-01-29');
  expect(days.at(-1)?.key).toBe('2024-03-03');
});

it('counts local calendar days even when crossing a daylight-saving boundary', () => {
  const start = new Date(2026, 2, 7);
  const end = addCalendarDays(start, 3);
  expect(calendarDayDistance(start, end)).toBe(3);
  expect(calendarDayDistance(end, start)).toBe(-3);
});

it('finds the Chinese New Year and its eve without treating a leap month as a festival', () => {
  const spring = new Date(2026, 1, 17);
  expect(lunarLabel(spring, false)).toBe('Lunar 1/1');
  expect(calendarEvents(spring).map((event) => event.name[0])).toContain('春节');
  expect(calendarEvents(addCalendarDays(spring, -1)).map((event) => event.name[0])).toContain(
    '除夕',
  );
  expect(lunarLabel(new Date(2025, 6, 25), false)).toBe('Lunar 6/1 (leap month)');
  expect(calendarEvents(new Date(2023, 2, 23)).map((event) => event.name[0])).not.toContain(
    '龙抬头',
  );
});

it('includes moving international events and solar terms', () => {
  const names = (date: Date) => calendarEvents(date).map((event) => event.name[0]);
  expect(names(new Date(2026, 10, 26))).toContain('感恩节');
  expect(names(new Date(2026, 10, 27))).toContain('黑色星期五');
  expect(names(new Date(2026, 3, 5))).toContain('复活节');
  expect(names(new Date(2026, 5, 21))).toContain('夏至');
  expect(names(new Date(2026, 11, 22))).toContain('冬至');
  expect(names(new Date(2026, 3, 5))).toContain('清明');
  expect(lunarDate(new Date(2026, 1, 17))).toMatchObject({
    year: '丙午',
    zodiac: '马',
    shortText: '正月',
  });
});

it('supports four- and six-week months, including a year boundary', () => {
  expect(calendarMonth(new Date(2021, 1, 1))).toHaveLength(28);
  expect(calendarMonth(new Date(2026, 2, 1))).toHaveLength(42);
  expect(calendarDateKey(selectCalendarMonth(new Date(2026, 11, 31), 2026, 12))).toBe('2027-01-31');
});
