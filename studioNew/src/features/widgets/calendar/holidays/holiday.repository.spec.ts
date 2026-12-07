import { expect, it, vi } from 'vitest';
import { CACHE_TTL_MS, createHolidayRepository, resolveHolidayData } from './holiday.repository';
import { SOURCE_URLS } from './holiday.service';

const now = Date.UTC(2026, 0, 1);

function primaryBody() {
  return JSON.stringify({
    Name: '测试',
    Version: '1',
    Generated: '20251104T235904Z',
    Timezone: 'Asia/Shanghai',
    Years: {
      2026: ['元旦', '春节', '清明节', '劳动节', '端午节', '中秋节', '国庆节'].map(
        (Name, index) => {
          const prefix = `2026-${String(index + 1).padStart(2, '0')}`;
          return {
            Name,
            StartDate: `${prefix}-01`,
            EndDate: `${prefix}-02`,
            Duration: 2,
            CompDays: [`${prefix}-04`],
          };
        },
      ),
    },
  });
}

function ics(date: string) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `UID:${date}`,
    `DTSTART;VALUE=DATE:${date}`,
    'SUMMARY:测试安排',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

it('shares pending requests, loads ICS on missing primary coverage and caches both feeds', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
    if (url === SOURCE_URLS.lanceliao) return new Response(primaryBody());
    return new Response(ics(url === SOURCE_URLS.muhacRest ? '20270101' : '20270104'));
  });
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
  const repository = createHolidayRepository({ storage, fetcher, now: () => now });
  const primary = repository.refresh(2026);
  expect(repository.refresh(2027)).toBe(primary);
  await primary;

  const data = resolveHolidayData(repository.getState().snapshots);
  expect(data.coverage).toMatchObject({ 2026: 'complete', 2027: 'partial', 2028: 'unavailable' });
  expect(data.events).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ date: '2026-01-01', endDate: '2026-01-03', type: 'dayoff' }),
      expect.objectContaining({ date: '2027-01-04', type: 'workday' }),
    ]),
  );
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(Object.values(SOURCE_URLS));

  const restored = createHolidayRepository({ storage, fetcher, now: () => now + CACHE_TTL_MS - 1 });
  await restored.refresh(2027);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(restored.getState().snapshots).toHaveLength(2);

  fetcher.mockRejectedValue(new Error('Failed to fetch'));
  const stale = createHolidayRepository({ storage, fetcher, now: () => now + CACHE_TTL_MS });
  await stale.refresh(2027);
  await stale.refresh(2027);
  expect(fetcher).toHaveBeenCalledTimes(6);
  expect(resolveHolidayData(stale.getState().snapshots).coverage[2027]).toBe('partial');
});

it('does not request the backup feed when the primary source covers the requested year', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(primaryBody()));
  const repository = createHolidayRepository({ storage: null, fetcher, now: () => now });
  await repository.refresh(2026);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    SOURCE_URLS.lanceliao,
    expect.objectContaining({ credentials: 'omit' }),
  );
});
