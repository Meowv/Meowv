import type { Component } from 'vue';
import type { UiIconName } from '@/shared/icons/types';
import { tools } from '@/i18n/tools';
import { pdfActions } from './modules/pdf/actions';
import { imageActions } from './modules/image/actions';
export const categories = ['全部', '文件', '开发', '语言', '实用', '趣味'];
export type Tool = {
  id: string;
  category: number;
  icon: UiIconName;
  aliases: string;
  title: string;
  load: () => Promise<{ default: Component }>;
  actions: readonly string[];
  heavy: boolean;
  network: boolean;
};
function tool(
  id: keyof typeof tools,
  category: number,
  icon: UiIconName,
  aliases: string,
  load: Tool['load'],
  actions: readonly string[] = [],
): Tool {
  const name = id.slice(6);
  return {
    id: name,
    title: tools[id],
    category,
    icon,
    aliases,
    load,
    actions,
    heavy: ['image', 'pdf', 'sqlite', 'cube-solver'].includes(name),
    network: ['translation', 'prompt-enhancer'].includes(name),
  };
}
export const catalog = [
  tool(
    'tools.image',
    1,
    'image',
    'tupiangongju tpgj photo png jpeg webp',
    () => import('./modules/image/index.vue'),
    imageActions,
  ),
  tool(
    'tools.pdf',
    1,
    'file-text',
    'pdfgongju pdfgj',
    () => import('./modules/pdf/index.vue'),
    pdfActions,
  ),
  tool(
    'tools.json',
    2,
    'code',
    'jsonbianjiqi jsonbjq jsonc 格式化',
    () => import('./modules/json/index.vue'),
  ),
  tool(
    'tools.text-json-diff',
    2,
    'compare',
    'wenbenduibi wbdb jsonduibi compare',
    () => import('./modules/text-json-diff/index.vue'),
  ),
  tool(
    'tools.sqlite',
    2,
    'database',
    'sql 数据库 shujuku sjk',
    () => import('./modules/sqlite/index.vue'),
  ),
  tool(
    'tools.encoding-converter',
    2,
    'code',
    'bianmazhuanhuan bmzh base64 url unicode html hex',
    () => import('./modules/encoding-converter/index.vue'),
  ),
  tool(
    'tools.prompt-enhancer',
    2,
    'sparkles',
    'zengqiangtishici zqtsc',
    () => import('./modules/prompt-enhancer/index.vue'),
  ),
  tool(
    'tools.translation',
    3,
    'language',
    'zhongyingfanyi zyfy translate',
    () => import('./modules/translation/index.vue'),
  ),
  tool(
    'tools.simplified-traditional-converter',
    3,
    'writing',
    'fanjianhuzhuan fjhz 简繁',
    () => import('./modules/simplified-traditional-converter/index.vue'),
  ),
  tool(
    'tools.chinese-pronunciation',
    3,
    'volume',
    'hanzibiaozhunfayin hzbzfy pinyin 拼音',
    () => import('./modules/chinese-pronunciation/index.vue'),
  ),
  tool(
    'tools.chinese-stroke-order',
    3,
    'brush',
    'hanzibishun hzbs strokes',
    () => import('./modules/chinese-stroke-order/index.vue'),
  ),
  tool(
    'tools.color-picker',
    4,
    'palette',
    'yansexuanzeqi ysxzq rgb hsl hsv cmyk 取色器',
    () => import('./modules/color-picker/index.vue'),
  ),
  tool(
    'tools.qr-code',
    4,
    'qrcode',
    'erweima ewm qrcode',
    () => import('./modules/qr-code/index.vue'),
  ),
  tool(
    'tools.special-symbols',
    4,
    'type',
    'teshufuhao tsfh',
    () => import('./modules/special-symbols/index.vue'),
  ),
  tool(
    'tools.keyboard-visualizer',
    4,
    'keyboard',
    'jianpankeshihua jpksh',
    () => import('./modules/keyboard-visualizer/index.vue'),
  ),
  tool(
    'tools.calculation-paper',
    4,
    'calculator',
    'jisuangaozhi jsgz',
    () => import('./modules/calculation-paper/index.vue'),
  ),
  tool(
    'tools.answer-book',
    5,
    'notebook',
    'daanzhishu dazs',
    () => import('./modules/answer-book/index.vue'),
  ),
  tool(
    'tools.cube-solver',
    5,
    'cube',
    'mofanghuanyuan mfhy rubik',
    () => import('./modules/cube-solver/index.vue'),
  ),
  tool(
    'tools.emoji-match',
    5,
    'smile',
    'biaoqingfuhaoxiaochu bqfhxc',
    () => import('./modules/emoji-match/index.vue'),
  ),
];
export function search(query: string, category = 0) {
  const q = query.toLowerCase().replace(/\s/g, '');
  return catalog
    .flatMap((tool) => {
      const row = { tool, action: '', label: tool.title, rank: 0 };
      if (!q) return !category || tool.category === category ? [row] : [];
      const title = tool.title.toLowerCase().replace(/\s/g, '');
      if (title === q || tool.id === q) return [row];
      const hits = tool.actions.filter((a) => a.toLowerCase().replace(/\s/g, '').includes(q));
      if (hits.length)
        return hits.map((action) => ({
          ...row,
          action,
          label: tool.title + ' · ' + action,
          rank: 1,
        }));
      if (title.includes(q) || tool.id.includes(q) || tool.aliases.includes(q))
        return [{ ...row, rank: title.includes(q) ? 2 : 3 }];
      return [];
    })
    .sort((a, b) => a.rank - b.rank);
}
