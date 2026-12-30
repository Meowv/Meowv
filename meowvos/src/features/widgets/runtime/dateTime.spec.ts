import { expect, it } from 'vitest';
import { dateTimeInputIso, dateTimeInputValue, parseTargetDate } from './dateTime';

it('round-trips wall time in the effective time zone and handles fractional-hour offsets', () => {
  const value = '2026-12-27T00:00';
  const iso = dateTimeInputIso(value, 'Asia/Shanghai');
  expect(iso).toBe('2026-12-26T16:00:00.000Z');
  expect(dateTimeInputValue(iso, 'Asia/Shanghai')).toBe(value);
  expect(dateTimeInputValue(iso, 'Asia/Kathmandu')).toBe('2026-12-26T21:45');
  const local = new Date(2026, 11, 27, 0, 0);
  expect(dateTimeInputIso(value, 'invalid-zone')).toBe(local.toISOString());
});

it('rejects impossible dates, times and date-only instants', () => {
  expect(dateTimeInputValue('2026-02-17T00:00:00Z', 'Asia/Shanghai')).toBe('2026-02-17T08:00');
  expect(dateTimeInputIso('2028-02-29T12:00', 'UTC')).toBe('2028-02-29T12:00:00.000Z');
  for (const value of ['', 'invalid', '2026-02-30T12:00', '2026-11-27T25:00', '2026-01-01T24:00']) {
    expect(dateTimeInputIso(value, 'UTC'), value).toBeNull();
  }
  for (const value of [
    '',
    '2026-02-17',
    '2026-02-29',
    '2026-02-30T00:00:00Z',
    '2026-01-01T24:00:00Z',
  ]) {
    expect(parseTargetDate(value), value).toBeNaN();
  }
  expect(parseTargetDate('2026-12-27T00:00:00+08:00')).toBe(Date.parse('2026-12-26T16:00:00Z'));
});

it('rejects skipped local minutes and resolves repeated minutes to the earlier instant', () => {
  expect(dateTimeInputIso('2026-03-08T02:30', 'America/New_York')).toBeNull();
  expect(dateTimeInputIso('2026-11-01T01:30', 'America/New_York')).toBe('2026-11-01T05:30:00.000Z');
  expect(dateTimeInputIso('2026-10-04T02:15', 'Australia/Lord_Howe')).toBeNull();
  expect(dateTimeInputIso('2011-12-30T13:00', 'Pacific/Apia')).toBeNull();
});
