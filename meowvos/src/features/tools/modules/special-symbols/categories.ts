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
  Popular: '常用',
  Letters: '字母',
  Punctuation: '标点',
  Math: '数学',
  Numbers: '数字序号',
  Currency: '货币',
  Symbols: '符号',
  Hieroglyphs: '象形字符',
  Arrows: '箭头',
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
    .then(({ default: data }) => (Array.isArray(data) ? data : []))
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

export function htmlEntityOf(item: CharacterItem): string {
  if (item.html) return item.html;
  const cps = codePointsOf(item.value);
  return cps.length === 1 ? `&#${cps[0]};` : '';
}
