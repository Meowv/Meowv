import { defaultT, SUPPORTED_LOCALES, translate } from '@/i18n';
// 持久化只写稳定标识。读取旧收藏时也接受最初版本的中文名称。
const actionKeys: Record<string, Record<string, string>> = {
  image: {
    crop: 'tools.action.image.crop',
    resize: 'tools.action.image.resize',
    corners: 'tools.action.image.corners',
    pad: 'tools.action.image.pad',
    watermark: 'tools.action.watermark',
    merge: 'tools.action.image.merge',
    colors: 'tools.action.image.colors',
    compress: 'tools.action.image.compress',
    convert: 'tools.action.image.convert',
    pdf: 'tools.action.image.pdf',
    gif: 'tools.action.image.gif',
    'video-gif': 'tools.action.image.video-gif',
  },
  pdf: {
    merge: 'tools.action.pdf.merge',
    arrange: 'tools.action.pdf.arrange',
    delete: 'tools.action.pdf.delete',
    rotate: 'tools.action.pdf.rotate',
    watermark: 'tools.action.watermark',
    number: 'tools.action.pdf.number',
    split: 'tools.action.pdf.split',
    extract: 'tools.action.pdf.extract',
    images: 'tools.action.pdf.images',
    metadata: 'tools.action.pdf.metadata',
  },
  json: {
    format: 'tools.action.json.format',
    compact: 'tools.action.json.compact',
    sort: 'tools.action.json.sort',
    uncomment: 'tools.action.json.uncomment',
  },
  'text-json-diff': {
    text: 'tools.action.text-json-diff.text',
    json: 'tools.action.text-json-diff.json',
  },
  'encoding-converter': {
    encode: 'tools.action.encoding-converter.encode',
    decode: 'tools.action.encoding-converter.decode',
  },
  'simplified-traditional-converter': {
    s2t: 'tools.action.simplified-traditional-converter.s2t',
    t2s: 'tools.action.simplified-traditional-converter.t2s',
  },
  'qr-code': {
    generate: 'tools.action.qr-code.generate',
    scan: 'tools.action.qr-code.scan',
  },
};
export function actionId(tool: string, label: string) {
  if (!label) return '';
  if (!Object.hasOwn(actionKeys, tool)) return undefined;
  const entries = actionKeys[tool];
  if (!entries) return undefined;
  if (Object.hasOwn(entries, label)) return label;
  return Object.keys(entries).find((key) =>
    SUPPORTED_LOCALES.some((locale) => translate(locale, entries[key]!) === label),
  );
}
export function actionLabel(tool: string, id: string) {
  const entries = actionKeys[tool];
  return entries && Object.hasOwn(entries, id) ? defaultT(entries[id]!) : '';
}

export function actionNames(tool: string) {
  return Object.keys(actionKeys[tool] ?? {}).map((id) => actionLabel(tool, id));
}
