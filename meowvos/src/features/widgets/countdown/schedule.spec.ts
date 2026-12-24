import { expect, it } from 'vitest';
import { scheduledCountdown } from './schedule';
import { validateCountdownBackup, normalizeCountdownConfig } from './countdownConfig';

const targetDate = '2026-12-26T16:00:00Z';
it('counts local midnights and keeps the entire target day for calendar repeats', () => {
  const calc = (time: string) =>
    scheduledCountdown(
      Date.parse(targetDate),
      Date.parse(time),
      { countMode: 'calendar', repeat: 'weekly' },
      'Asia/Shanghai',
    );
  expect(calc('2026-12-26T15:59:59Z')).toMatchObject({ days: 1, status: 'future' });
  expect(calc('2026-12-27T15:59:59Z')).toMatchObject({ days: 0, status: 'reached' });
  expect(calc('2026-12-27T16:00:00Z')).toMatchObject({ days: 6, status: 'future' });
});
it('clamps short months without losing the original 31st or leap date', () => {
  const calc = (time: string) =>
    scheduledCountdown(
      Date.parse('2026-01-31T09:00Z'),
      Date.parse(time),
      { repeat: 'monthly' },
      'UTC',
    );
  expect(calc('2026-02-28T09:00Z').status).toBe('reached');
  expect(calc('2026-03-01T09:00Z').days).toBe(30);
  expect(
    scheduledCountdown(
      Date.parse('2024-02-29T09:00Z'),
      Date.parse('2027-02-28T09:00Z'),
      { repeat: 'yearly' },
      'UTC',
    ).status,
  ).toBe('reached');
});
it('uses local time for weekly repeats and measures ring progress across DST', () => {
  const calc = (now: string) =>
    scheduledCountdown(
      Date.parse('2026-03-01T14:00Z'),
      Date.parse(now),
      { repeat: 'weekly' },
      'America/New_York',
    );
  expect(calc('2026-03-08T12:00Z')).toMatchObject({ hours: 1, days: 0 });
  expect(calc('2026-03-08T12:00Z').progress).toBeCloseTo(166 / 167);
  expect(calc('2026-03-08T13:00Z').progress).toBe(1);
  expect(calc('2026-03-08T13:00:01Z').days).toBe(6);
});
it('rejects external photo references and unsupported settings from backups', () => {
  const config = {
    widgetType: 'countdown' as const,
    eventName: '',
    targetDate,
    photoId: 'https://example.com/image',
    background: 'url(test)',
  };
  expect(validateCountdownBackup({ ...config, background: 'night' })).toBe('photoId');
  expect(validateCountdownBackup({ targetDate, repeat: 'daily' })).toBe('repeat');
  expect(normalizeCountdownConfig(config)).toEqual({
    widgetType: 'countdown',
    targetDate,
    eventName: '',
  });
});
