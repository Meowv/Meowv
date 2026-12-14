import { computed, type Ref } from 'vue';
import { intlLocale } from '@/i18n';
import { supportedTimeZone, systemTimeZone, timeZoneLabel } from '@/shared/time/timeZones';
import type { WidgetCardProps } from '../contract';

export function useClockTime(props: WidgetCardProps, now: Readonly<Ref<Date>>) {
  const globalZone = computed(() => supportedTimeZone(props.timeZone));
  const overrideZone = computed(() => {
    const config = props.item.widgetConfig;
    return config?.widgetType === 'clock' ? supportedTimeZone(config.timezone) : undefined;
  });
  const timeZone = computed(() => overrideZone.value ?? globalZone.value);
  const zoneLabel = computed(() => {
    const zone = timeZone.value;
    if (!zone) return '';
    if (overrideZone.value) return timeZoneLabel(zone, props.t);
    const resolvedZone = new Intl.DateTimeFormat(undefined, { timeZone: zone }).resolvedOptions()
      .timeZone;
    return resolvedZone === systemTimeZone() ? '' : timeZoneLabel(zone, props.t);
  });

  const timeFormatter = computed(
    () =>
      new Intl.DateTimeFormat('en', {
        timeZone: timeZone.value,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }),
  );
  const dateFormatter = computed(
    () =>
      new Intl.DateTimeFormat(intlLocale(props.language), {
        timeZone: timeZone.value,
        month: 'short',
        day: 'numeric',
        weekday: 'short',
      }),
  );

  const time = computed(() => {
    const parts = timeFormatter.value.formatToParts(now.value);
    const hour = parts.find(({ type }) => type === 'hour')!.value;
    const minute = parts.find(({ type }) => type === 'minute')!.value;
    const second = Number(parts.find(({ type }) => type === 'second')!.value);
    return {
      digital: `${hour}:${minute}`,
      hour: (Number(hour) % 12) * 30 + Number(minute) * 0.5 + second / 120,
      minute: Number(minute) * 6 + second * 0.1,
      second: second * 6,
    };
  });

  const currentMinute = computed(() => Math.floor(now.value.getTime() / 60_000) * 60_000);
  const date = computed(() => {
    const parts = dateFormatter.value.formatToParts(currentMinute.value);
    const day = parts.find(({ type }) => type === 'day')!.value;
    const weekday = parts.find(({ type }) => type === 'weekday')!.value;
    return {
      compact: `${day} ${weekday}`,
      full: parts
        .map(({ type, value }, index) =>
          type === 'weekday' && index > 0 && !/[\s\p{P}]$/u.test(parts[index - 1]!.value)
            ? ` ${value}`
            : value,
        )
        .join(''),
    };
  });

  return { time, date, zoneLabel };
}
