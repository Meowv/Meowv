// 持久化只写稳定标识。读取旧收藏时也接受最初版本的中文名称。
export const actionLabels: Record<string, Record<string, string>> = {
  image: {
    crop: '图片裁剪',
    resize: '图片尺寸调整',
    corners: '图片添加圆角',
    pad: '图片补边留白',
    watermark: '添加水印',
    merge: '图片合并',
    colors: '图片取色与主色提取',
    compress: '图片压缩',
    convert: '图片格式转换',
    pdf: '图片转 PDF',
    gif: '合并为 GIF',
    'video-gif': '视频转 GIF',
  },
  pdf: {
    merge: '合并 PDF',
    arrange: '整理 PDF 页面',
    delete: '删除 PDF 页面',
    rotate: '旋转 PDF',
    watermark: '添加水印',
    number: '添加页码',
    split: '拆分 PDF',
    extract: '提取 PDF 页面',
    images: 'PDF 转图片',
    metadata: 'PDF 元数据',
  },
  json: {
    format: '格式化',
    compact: '压缩',
    sort: '排序',
    uncomment: '去除注释',
  },
  'text-json-diff': {
    text: '文本模式',
    json: 'JSON 模式',
  },
  'encoding-converter': {
    encode: 'Base64 编码',
    decode: 'Base64 解码',
  },
  'simplified-traditional-converter': {
    s2t: '简转繁',
    t2s: '繁转简',
  },
  'qr-code': {
    generate: '生成二维码',
    scan: '二维码识别',
  },
};
export function actionId(tool: string, label: string) {
  if (!label) return '';
  if (!Object.hasOwn(actionLabels, tool)) return undefined;
  const entries = actionLabels[tool];
  if (!entries) return undefined;
  if (Object.hasOwn(entries, label)) return label;
  return Object.keys(entries).find((key) => entries[key] === label);
}
export function actionLabel(tool: string, id: string) {
  const entries = actionLabels[tool];
  return entries && Object.hasOwn(entries, id) ? entries[id] : '';
}
