import type { DesktopItem } from '@/domain/desktop';
import type { WidgetConfig } from '@/domain/widget';
import { parseTargetDate } from '../runtime/dateTime';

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

export function normalizeCountdownConfig(config: WidgetConfig): WidgetConfig {
  if (config.widgetType !== 'countdown') return config;
  const eventName = limitCountdownName((config.eventName ?? '').trim());
  return eventName === config.eventName ? config : { ...config, eventName };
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
  return undefined;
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
