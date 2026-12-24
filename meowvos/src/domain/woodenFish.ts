export const WOODEN_FISH_MAX_MUTED = 256;
const MAX_DAYS = 40;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** 跨设备同步的电子木鱼数据，存放在偏好文档的 `woodenFish` 字段。 */
export interface WoodenFishSynced {
  version: 1;
  total: number;
  days: Record<string, number>;
  muted: string[];
}

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validMuted(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200;
}

export function normalizeWoodenFish(value: unknown): WoodenFishSynced | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const { version, total, days, muted } = value as Partial<WoodenFishSynced>;
  if (version !== 1 || !validCount(total)) return undefined;
  if (!days || typeof days !== 'object' || Array.isArray(days)) return undefined;
  const entries = Object.entries(days);
  if (entries.length > MAX_DAYS) return undefined;
  const cleanDays: Record<string, number> = {};
  for (const [day, count] of entries) {
    if (!DAY_PATTERN.test(day) || !validCount(count)) return undefined;
    cleanDays[day] = count;
  }
  if (
    !Array.isArray(muted) ||
    muted.length > WOODEN_FISH_MAX_MUTED ||
    !muted.every(validMuted)
  )
    return undefined;
  return {
    version: 1,
    total,
    days: cleanDays,
    muted: [...new Set(muted)].slice(-WOODEN_FISH_MAX_MUTED),
  };
}

/** 幂等合并：累计取大、按日取大、静音取并集，重复合并不会累加。 */
export function mergeWoodenFish(left: unknown, right: unknown): WoodenFishSynced {
  const a = normalizeWoodenFish(left) ?? { version: 1, total: 0, days: {}, muted: [] };
  const b = normalizeWoodenFish(right) ?? { version: 1, total: 0, days: {}, muted: [] };
  const days: Record<string, number> = { ...a.days };
  for (const [day, count] of Object.entries(b.days)) {
    days[day] = Math.max(days[day] ?? 0, count);
  }
  return {
    version: 1,
    total: Math.max(a.total, b.total),
    days,
    muted: [...new Set([...a.muted, ...b.muted])].slice(-WOODEN_FISH_MAX_MUTED),
  };
}
