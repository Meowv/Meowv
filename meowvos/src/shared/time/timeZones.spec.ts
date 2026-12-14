import { CLOCK_CITIES, searchCities } from './timeZoneCities';
import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import {
  dateInTimeZone,
  effectiveTimeZone,
  supportedTimeZone,
  systemTimeZone,
  timeZoneLabel,
  timeZones,
} from './timeZones';

it('keeps the original cities and supports saved IANA aliases', () => {
  expect(timeZones).toContain('Asia/Kolkata');
  expect(timeZones).toContain('Africa/Johannesburg');
  expect(supportedTimeZone('US/Eastern')).toBe('US/Eastern');
  expect(timeZoneLabel('Asia/Shanghai', defaultT)).toContain('上海');
  expect(timeZoneLabel('America/New_York')).toBe('New York');
});

it('falls back to local time for unknown or empty time zones', () => {
  expect(supportedTimeZone('Asia/Imaginary')).toBeUndefined();
  expect(supportedTimeZone('')).toBeUndefined();
  expect(effectiveTimeZone('')).toBe(systemTimeZone());
  expect(effectiveTimeZone('Asia/Imaginary')).toBe(systemTimeZone());
  expect(effectiveTimeZone('Asia/Tokyo')).toBe('Asia/Tokyo');
});

it('reads the calendar date in the configured zone rather than the machine zone', () => {
  const instant = new Date('2026-12-31T16:30:00Z');
  const tokyo = dateInTimeZone('Asia/Tokyo', instant);
  const losAngeles = dateInTimeZone('America/Los_Angeles', instant);
  expect([tokyo.getFullYear(), tokyo.getMonth(), tokyo.getDate()]).toEqual([2027, 0, 1]);
  expect([losAngeles.getFullYear(), losAngeles.getMonth(), losAngeles.getDate()]).toEqual([
    2026, 11, 31,
  ]);
});

it('uses the same cities for settings, widgets and world clock search', () => {
  expect(new Set(timeZones)).toEqual(new Set(CLOCK_CITIES.map((city) => city.timezone)));
  expect(timeZones.length).toBe(new Set(timeZones).size);
  expect(searchCities('peking')[0]?.timezone).toBe('Asia/Shanghai');
  expect(searchCities('America/New_York')[0]?.id).toBe('new-york');
  expect(timeZoneLabel('Asia/Kathmandu', defaultT)).toBe('加德满都');
});
