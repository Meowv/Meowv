export type CountdownStatus = 'future' | 'reached' | 'past' | 'invalid';

export interface CountdownResult {
  status: CountdownStatus;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
}

const SECONDS_PER_DAY = 86_400;

export function calculateCountdown(targetMs: number, nowMs: number): CountdownResult {
  const difference = targetMs - nowMs;
  if (!Number.isFinite(difference)) {
    return { status: 'invalid', days: 0, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  }

  const status = difference > 0 ? 'future' : difference > -1000 ? 'reached' : 'past';
  const totalSeconds =
    difference > 0 ? Math.ceil(difference / 1000) : Math.floor(Math.abs(difference) / 1000);

  return {
    status,
    totalSeconds,
    days: Math.floor(totalSeconds / SECONDS_PER_DAY),
    hours: Math.floor((totalSeconds % SECONDS_PER_DAY) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}
