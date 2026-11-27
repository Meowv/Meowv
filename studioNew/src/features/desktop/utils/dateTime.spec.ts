import { expect, it } from 'vitest'
import { dateTimeInputIso, dateTimeInputValue } from './dateTime'

it('keeps local wall-clock time when editing an ISO countdown', () => {
  const value = '2026-11-27T16:30'
  const iso = dateTimeInputIso(value)
  expect(iso).toBe(new Date(2026, 10, 27, 16, 30).toISOString())
  expect(dateTimeInputValue(iso!)).toBe(value)
})

it('supports date-only imports and rejects empty or impossible input', () => {
  expect(dateTimeInputValue('2026-02-17')).toBe('2026-02-17T00:00')
  for (const value of ['', 'invalid', '2026-02-30T12:00', '2026-11-27T25:00']) {
    expect(dateTimeInputIso(value), value).toBeNull()
  }
  expect(dateTimeInputValue('invalid')).toBe('')
})
