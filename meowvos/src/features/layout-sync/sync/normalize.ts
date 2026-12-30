import type { DesktopLayout } from '@/domain/desktop';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** 比较布局，不依赖对象属性顺序。 */
export function layoutsEqual(first: DesktopLayout, second: DesktopLayout): boolean {
  return canonicalJson(first) === canonicalJson(second);
}
