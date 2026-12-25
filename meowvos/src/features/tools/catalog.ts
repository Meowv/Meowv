import type { Component } from 'vue';
import type { UiIconName } from '@/shared/icons/types';
import { tools } from '@/i18n/tools';
import { pdfActions } from './modules/pdf/actions';
import { imageActions } from './modules/image/actions';

export type ToolCategoryId = 'file' | 'dev' | 'daily';
export const categories: readonly { id: ToolCategoryId; labelKey: string }[] = [
  { id: 'file', labelKey: 'tools.category.file' },
  { id: 'dev', labelKey: 'tools.category.dev' },
  { id: 'daily', labelKey: 'tools.category.daily' },
];

export type Tool = {
  id: string;
  category: ToolCategoryId;
  icon: UiIconName;
  aliases: string;
  title: string;
  load: () => Promise<{ default: Component }>;
  actions: readonly string[];
  heavy: boolean;
};

function tool(
  id: keyof typeof tools,
  category: ToolCategoryId,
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
    heavy: name === 'image' || name === 'pdf',
  };
}

export const catalog: readonly Tool[] = [
  tool(
    'tools.image',
    'file',
    'image',
    'tupiangongju tpgj photo png jpeg webp 压缩 裁剪 水印',
    () => import('./modules/image/index.vue'),
    imageActions,
  ),
  tool(
    'tools.pdf',
    'file',
    'file-text',
    'pdfgongju pdfgj 合并 拆分 页码',
    () => import('./modules/pdf/index.vue'),
    pdfActions,
  ),
  tool(
    'tools.json',
    'dev',
    'code',
    'jsonbianjiqi jsonbjq jsonc 格式化 压缩 注释',
    () => import('./modules/json/index.vue'),
  ),
  tool(
    'tools.text-json-diff',
    'dev',
    'compare',
    'wenbenduibi wbdb jsonduibi compare 差异 diff',
    () => import('./modules/text-json-diff/index.vue'),
  ),
  tool(
    'tools.encoding-converter',
    'dev',
    'terminal',
    'bianmazhuanhuan bmzh base64 url unicode html hex 编码 解码',
    () => import('./modules/encoding-converter/index.vue'),
  ),
  tool(
    'tools.simplified-traditional-converter',
    'daily',
    'writing',
    'fanjianhuzhuan fjhz 简繁 简体 繁体',
    () => import('./modules/simplified-traditional-converter/index.vue'),
  ),
  tool(
    'tools.color-picker',
    'daily',
    'palette',
    'yansexuanzeqi ysxzq rgb hsl hsv cmyk 取色器 色值',
    () => import('./modules/color-picker/index.vue'),
  ),
  tool(
    'tools.qr-code',
    'daily',
    'qrcode',
    'erweima ewm qrcode 二维码生成 识别 扫码',
    () => import('./modules/qr-code/index.vue'),
    ['生成二维码', '二维码识别'],
  ),
  tool(
    'tools.special-symbols',
    'daily',
    'type',
    'teshufuhao tsfh 符号 数学 箭头 标点',
    () => import('./modules/special-symbols/index.vue'),
  ),
];

export function search(query: string, category: ToolCategoryId | 'all' = 'all') {
  const q = query.toLowerCase().replace(/\s/g, '');
  return catalog
    .flatMap((tool) => {
      const row = { tool, action: '', label: tool.title, rank: 0 };
      if (category !== 'all' && tool.category !== category) return [];
      if (!q) return [row];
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
