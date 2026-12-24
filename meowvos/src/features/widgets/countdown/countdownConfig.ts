import type { DesktopItem } from '@/domain/desktop';
import type { WidgetConfig } from '@/domain/widget';
import { parseTargetDate } from '../runtime/dateTime';
import { hexColor, repeats, styles, themes } from './appearance';

const EVENT_NAME_LIMIT = 40;

export function createCountdownConfig(): WidgetConfig<'countdown'> {
  return {
    widgetType: 'countdown',
    eventName: '',
    targetDate: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  };
}

export function limitCountdownName(value: string): string {
  return Array.from(value).slice(0, EVENT_NAME_LIMIT).join('');
}

const checks: Record<string, (value: string) => boolean> = {
  emoji: (v) =>
    v.length <= 32 && (!v || /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(v)),
  message: (v) => v.length <= 60,
  background: (v) => Object.hasOwn(themes, v) || hexColor.test(v),
  photoId: (v) => /^[a-f0-9-]{36}$/.test(v),
  appearance: (v) => styles.some((x) => x === v),
  repeat: (v) => repeats.some((x) => x === v),
  countMode: (v) => v === 'exact' || v === 'calendar',
  clockDisplay: (v) => v === 'show' || v === 'hide',
  startedAt: (v) => Number.isFinite(parseTargetDate(v)),
};
function invalidOption(draft: Record<string, unknown>) {
  return Object.keys(checks).find(
    (key) => key in draft && (typeof draft[key] !== 'string' || !checks[key](draft[key])),
  );
}

export function normalizeCountdownConfig(config: WidgetConfig): WidgetConfig {
  if (config.widgetType !== 'countdown') return config;
  const eventName = limitCountdownName((config.eventName ?? '').trim());
  const normalized = { ...config, eventName };
  for (const key of Object.keys(checks)) {
    const value = normalized[key as keyof typeof normalized];
    if (key in normalized && (typeof value !== 'string' || !checks[key](value)))
      Reflect.deleteProperty(normalized, key);
  }
  return normalized;
}

export function validateCountdownConfig(draft: Record<string, unknown>) {
  return Number.isFinite(parseTargetDate(draft.targetDate))
    ? undefined
    : { field: 'targetDate', messageKey: 'widget.config.invalidDate' };
}

export function validateCountdownBackup(draft: Record<string, unknown>): string | undefined {
  if (validateCountdownConfig(draft)) return 'targetDate';
  if (
    typeof draft.eventName === 'string' &&
    limitCountdownName(draft.eventName) !== draft.eventName
  ) {
    return 'eventName';
  }
  return invalidOption(draft);
}

/** 判断组件列表中是否已有指向同一目标时刻的倒计时。 */
export function hasCountdownTarget(items: readonly DesktopItem[], targetDate: string): boolean {
  const target = parseTargetDate(targetDate);
  return items.some((item) => {
    if (item.type !== 'widget' || item.widgetType !== 'countdown') return false;
    const config = item.widgetConfig;
    if (config?.widgetType !== 'countdown') return false;
    return (
      config.targetDate === targetDate ||
      (Number.isFinite(target) && parseTargetDate(config.targetDate) === target)
    );
  });
}
