import { expect, it } from 'vitest';
import { calculateCountdown } from './countdownMath';

it.each([
  [-2000, 'future', 2],
  [-1, 'future', 1],
  [0, 'reached', 0],
  [999, 'reached', 0],
  [1000, 'past', 1],
  [60_000, 'past', 60],
] as const)('handles %s ms relative to the target', (now, status, totalSeconds) => {
  expect(calculateCountdown(0, now)).toMatchObject({ status, totalSeconds });
});

it('splits actual elapsed seconds into 24-hour days across year and daylight-saving changes', () => {
  const target = Date.parse('2027-01-01T02:15:12Z');
  const now = Date.parse('2026-12-30T01:02:01Z');
  expect(calculateCountdown(target, now)).toMatchObject({
    days: 2,
    hours: 1,
    minutes: 13,
    seconds: 11,
  });
  expect(
    calculateCountdown(
      Date.parse('2026-03-09T00:00:00-04:00'),
      Date.parse('2026-03-08T00:00:00-05:00'),
    ),
  ).toMatchObject({ days: 0, hours: 23 });
  expect(calculateCountdown(NaN, now).status).toBe('invalid');
});
