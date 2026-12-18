/** 在章节样式应用前归零负的垂直外边距，避免段落重叠。 */

/** 垂直外边距的长写属性。 */
const VERTICAL_LONGHANDS = [
  'margin-top',
  'margin-bottom',
  'margin-block-start',
  'margin-block-end',
] as const;

/** 与 `CSSStyleDeclaration` 结构兼容，便于在无 DOM 环境下测试。 */
export interface MarginStyleDeclaration {
  getPropertyValue(property: string): string;
  setProperty(property: string, value: string): void;
}

/**
 * 简写属性里代表「上/下」的分量下标。
 * `margin: a` → 四边；`a b` → 上下 a；`a b c` → 上 a 下 c；`a b c d` → 上 a 下 c。
 */
function verticalShorthandIndexes(property: string, count: number): number[] {
  if (property === 'margin-block') return count === 1 ? [0] : [0, 1];
  if (count === 1 || count === 2) return [0];
  return [0, 2];
}

/** 就地归零 `style` 里的负垂直外边距。正值、`auto`、无法解析的值一律不动。 */
export function neutralizeNegativeVerticalMargins(style: MarginStyleDeclaration): void {
  for (const property of VERTICAL_LONGHANDS) {
    const value = style.getPropertyValue(property);
    if (value && Number.parseFloat(value) < 0) style.setProperty(property, '0');
  }
  for (const property of ['margin', 'margin-block'] as const) {
    const value = style.getPropertyValue(property);
    if (!value) continue;
    const parts = value.split(/\s+/).filter(Boolean);
    if (!parts.length || parts.length > 4) continue;
    let changed = false;
    for (const index of verticalShorthandIndexes(property, parts.length)) {
      if (Number.parseFloat(parts[index]) < 0) {
        parts[index] = '0';
        changed = true;
      }
    }
    if (changed) style.setProperty(property, parts.join(' '));
  }
}
