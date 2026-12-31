import { defaultT } from '@/i18n';
export const specialSymbolCategoryIds = [
  'Popular',
  'Letters',
  'Punctuation',
  'Math',
  'Numbers',
  'Currency',
  'Symbols',
  'Hieroglyphs',
  'Arrows',
  'Emoji',
] as const;

export type SpecialSymbolCategoryId = (typeof specialSymbolCategoryIds)[number];

export interface CharacterItem {
  value: string;
  name: string;
  unicode: string;
  html: string;
}

export const categoryLabels: Record<SpecialSymbolCategoryId, string> = {
  get Popular() {
    return defaultT('tools.special-symbols.popular');
  },
  get Letters() {
    return defaultT('tools.special-symbols.letters');
  },
  get Punctuation() {
    return defaultT('tools.special-symbols.punctuation');
  },
  get Math() {
    return defaultT('tools.special-symbols.math');
  },
  get Numbers() {
    return defaultT('tools.special-symbols.numbers');
  },
  get Currency() {
    return defaultT('tools.special-symbols.currency');
  },
  get Symbols() {
    return defaultT('tools.special-symbols.symbols');
  },
  get Hieroglyphs() {
    return defaultT('tools.special-symbols.hieroglyphs');
  },
  get Arrows() {
    return defaultT('tools.special-symbols.arrows');
  },
  Emoji: 'Emoji',
};

export const categoryAliases: Record<SpecialSymbolCategoryId, string> = {
  Popular: 'changyong common popular 常用 收藏',
  Letters: 'zimu letter letters 字母 希腊 greek',
  Punctuation: 'biaodian punctuation 标点 符号',
  Math: 'shuxue math 数学 公式 运算符',
  Numbers: 'shuzi number numbers 数字 序号 上下标',
  Currency: 'huobi currency 货币 钱币',
  Symbols: 'fuhao symbol symbols 符号 几何 技术',
  Hieroglyphs: 'xiangxing hieroglyph 象形 特殊字符',
  Arrows: 'jiantou arrow arrows 箭头 方向',
  Emoji: 'biaoqing emoji 表情 组合',
};

const loaders: Record<SpecialSymbolCategoryId, () => Promise<{ default: CharacterItem[] }>> = {
  Popular: () => import('./data/popular.json'),
  Letters: () => import('./data/letters.json'),
  Punctuation: () => import('./data/punctuation.json'),
  Math: () => import('./data/math.json'),
  Numbers: () => import('./data/numbers.json'),
  Currency: () => import('./data/currency.json'),
  Symbols: () => import('./data/symbols.json'),
  Hieroglyphs: () => import('./data/hieroglyphs.json'),
  Arrows: () => import('./data/arrows.json'),
  Emoji: () => import('./data/emoji.json'),
};

const cache = new Map<SpecialSymbolCategoryId, Promise<readonly CharacterItem[]>>();

export function loadSymbolCategory(id: SpecialSymbolCategoryId): Promise<readonly CharacterItem[]> {
  const hit = cache.get(id);
  if (hit) return hit;
  const pending = loaders[id]()
    .then(({ default: data }) =>
      Array.isArray(data)
        ? data.filter((item) => item && item.value && item.value.trim() !== '')
        : [],
    )
    .catch((error) => {
      cache.delete(id);
      throw error;
    });
  cache.set(id, pending);
  return pending;
}

export function codePointsOf(value: string): number[] {
  return Array.from(value, (ch) => ch.codePointAt(0)!);
}

export function formatCodePoint(value: string): string {
  return codePointsOf(value)
    .map((cp) => 'U+' + cp.toString(16).toUpperCase().padStart(4, '0'))
    .join(' ');
}

/**
 * 仅当以非变体选择符的组合附加符号开头时才需要虚线圆圈作基字符；
 * Emoji 内部的 FE0F 等变体选择符同属 Mn 类别，不能误判。
 */
export function isCombiningGlyph(value: string): boolean {
  const first = value.codePointAt(0);
  if (first === undefined) return false;
  if ((first >= 0xfe00 && first <= 0xfe0f) || (first >= 0xe0100 && first <= 0xe01ef)) return false;
  return /\p{M}/u.test(String.fromCodePoint(first));
}

/**
 * 组合附加符号单独渲染时没有基字符，会显示成空白；
 * 展示时前置 U+25CC 虚线圆圈作为基字符，复制仍使用原始字符。
 * 系统默认字体栈缺少 U+25CC 字形，会回退到异常字形，需配合
 * .symbol-glyph.is-combining 指定 Arial 等覆盖这些码点的字体。
 */
export function displayGlyphOf(value: string): string {
  return isCombiningGlyph(value) ? '\u{25CC}' + value : value;
}

export function htmlEntityOf(item: CharacterItem): string {
  if (item.html) return item.html;
  const cps = codePointsOf(item.value);
  return cps.length === 1 ? `&#${cps[0]};` : '';
}
