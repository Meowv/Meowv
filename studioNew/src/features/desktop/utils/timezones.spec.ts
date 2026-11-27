import { expect, it } from 'vitest'
import { supportedTimeZone, timeZoneLabel, timeZones } from './timezones'

it('keeps the original cities and supports saved IANA aliases', () => {
  expect(timeZones).toContain('Asia/Kolkata')
  expect(timeZones).toContain('Africa/Johannesburg')
  expect(supportedTimeZone('US/Eastern')).toBe('US/Eastern')
  expect(timeZoneLabel('Asia/Shanghai', true)).toContain('上海')
  expect(timeZoneLabel('America/New_York', false)).toBe('New York')
})

it('falls back to local time for unknown or empty time zones', () => {
  expect(supportedTimeZone('Asia/Imaginary')).toBeUndefined()
  expect(supportedTimeZone('')).toBeUndefined()
})
