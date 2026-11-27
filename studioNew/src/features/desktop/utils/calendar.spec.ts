import { expect, it } from 'vitest'
import { addCalendarDays, calendarDateKey, calendarDayDistance, calendarEvents, calendarMonth, lunarLabel, selectCalendarMonth } from './calendar'

it('starts the visible month on Sunday and clamps 31 January to leap day', () => {
  const february = selectCalendarMonth(new Date(2024, 0, 31), 2024, 1)
  expect(calendarDateKey(february)).toBe('2024-02-29')
  const days = calendarMonth(february)
  expect(days).toHaveLength(42)
  expect(calendarDateKey(days[0]!)).toBe('2024-01-28')
  expect(calendarDateKey(days.at(-1)!)).toBe('2024-03-09')
})

it('counts local calendar days even when crossing a daylight-saving boundary', () => {
  const start = new Date(2026, 2, 7)
  const end = addCalendarDays(start, 3)
  expect(calendarDayDistance(start, end)).toBe(3)
  expect(calendarDayDistance(end, start)).toBe(-3)
})

it('finds the Chinese New Year and its eve without treating a leap month as a festival', () => {
  const spring = new Date(2026, 1, 17)
  expect(lunarLabel(spring, false)).toBe('Lunar 1/1')
  expect(calendarEvents(spring).map((event) => event.name[0])).toContain('春节')
  expect(calendarEvents(addCalendarDays(spring, -1)).map((event) => event.name[0])).toContain('除夕')
  expect(lunarLabel(new Date(2025, 6, 25), false)).toBe('Lunar 6/1 (leap month)')
  expect(calendarEvents(new Date(2023, 2, 23)).map((event) => event.name[0])).not.toContain('龙抬头')
})

it('includes moving international events and solar terms', () => {
  const names = (date: Date) => calendarEvents(date).map((event) => event.name[0])
  expect(names(new Date(2026, 10, 26))).toContain('感恩节')
  expect(names(new Date(2026, 10, 27))).toContain('黑色星期五')
  expect(names(new Date(2026, 3, 5))).toContain('复活节')
  expect(calendarMonth(new Date(2026, 5, 1)).flatMap(names)).toContain('夏至')
})
