import { DESKTOP_LIMITS } from '@/domain/desktop'

/** 按原实现 `Array.from(value).length` 的方式统计 Unicode 码点。 */
export function countCodePoints(value: string): number {
  return Array.from(value).length
}

/** 把便签内容截断到最大长度，按码点计数（emoji 算一个）。 */
export function clampStickyNoteContent(
  value: string,
  max: number = DESKTOP_LIMITS.maxStickyNoteCodePoints,
): string {
  const chars = Array.from(value)
  if (chars.length <= max) return value
  return chars.slice(0, max).join('')
}
