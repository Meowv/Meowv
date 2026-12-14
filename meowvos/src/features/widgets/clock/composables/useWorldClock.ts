import { computed } from 'vue';
import { intlLocale, type Translate } from '@/i18n';
import { systemTimeZone, supportedTimeZone, timeZoneLabel } from '@/shared/time/timeZones';
import { cityById, cityByZone, cityName, countryName } from '@/shared/time/timeZoneCities';
import { dayDelta, formatDayDelta, formatDifference, readZone } from '../services/clockFormatter';
import type { LocalClockReading, WorldClockEntry, WorldClockReading } from '../types';

/**
 * 把「共享的当前时间 + 城市列表」翻译成读数。
 *
 * 所有城市共用同一个 `now`：一秒一次的重算全部发生在这里，
 * 组件只负责渲染，不各自建定时器。
 */
export interface WorldClockSources {
  entries: () => readonly WorldClockEntry[];
  now: () => Date;
  language: () => string;
  /** 设置页选定的生效时区；缺省跟随系统。 */
  timeZone?: () => string | undefined;
  t: Translate;
}

export function useWorldClock(sources: WorldClockSources) {
  const locale = computed(() => intlLocale(sources.language()));
  const localZone = computed(() => supportedTimeZone(sources.timeZone?.()) ?? systemTimeZone());

  const local = computed<LocalClockReading>(() => {
    const timezone = localZone.value;
    return {
      ...readZone(sources.now(), timezone, locale.value),
      timezone,
      zoneLabel: timeZoneLabel(timezone, sources.t),
    };
  });

  const readings = computed<WorldClockReading[]>(() => {
    const now = sources.now();
    const language = sources.language();
    const anchor = local.value;
    return sources.entries().flatMap((entry) => {
      const timezone = supportedTimeZone(entry.timezone);
      const city = cityById(entry.id) ?? (timezone ? cityByZone(timezone) : undefined);
      if (!timezone || !city) return [];
      const reading = readZone(now, timezone, locale.value);
      const difference = reading.offsetMinutes - anchor.offsetMinutes;
      const delta = dayDelta(anchor, reading);
      return [
        {
          ...reading,
          id: city.id,
          city: cityName(city, language),
          country: countryName(city, language),
          timezone,
          differenceMinutes: difference,
          difference: formatDifference(difference, sources.t),
          dayDelta: delta,
          dayLabel: formatDayDelta(delta, sources.t),
        },
      ];
    });
  });

  return { locale, localZone, local, readings };
}
