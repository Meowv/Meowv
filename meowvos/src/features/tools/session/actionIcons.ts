import type { UiIconName } from '@/shared/icons';
import { actionId } from './actionIds';

// 操作级图标：键为 actionIds.ts 中的稳定 actionId，供收藏/最近使用/搜索结果等条目展示。
export const actionIcons: Record<string, Record<string, UiIconName>> = {
  image: {
    crop: 'crop',
    resize: 'resize',
    corners: 'rounded-square',
    pad: 'fit-window',
    watermark: 'droplet',
    merge: 'files',
    colors: 'palette',
    compress: 'compress',
    convert: 'convert',
    pdf: 'pdf',
    gif: 'gif',
    'video-gif': 'film',
  },
  pdf: {
    merge: 'files',
    arrange: 'pages',
    delete: 'file-minus',
    rotate: 'rotate-right',
    watermark: 'droplet',
    number: 'list-numbered',
    split: 'cut',
    extract: 'file-export',
    images: 'image',
    metadata: 'info',
  },
  json: {
    format: 'braces',
    compact: 'compress',
    sort: 'sort',
    uncomment: 'code',
  },
  'text-json-diff': {
    text: 'file-text',
    json: 'braces',
  },
  'encoding-converter': {
    encode: 'lock',
    decode: 'unlock',
  },
  'simplified-traditional-converter': {
    s2t: 'arrow-right',
    t2s: 'arrow-left',
  },
  'qr-code': {
    generate: 'qrcode',
    scan: 'camera',
  },
};

export function actionIcon(toolId: string, action: string, fallback: UiIconName): UiIconName {
  const icons = actionIcons[toolId];
  if (!icons || !action) return fallback;
  const id = actionId(toolId, action);
  return (id && icons[id]) || fallback;
}
