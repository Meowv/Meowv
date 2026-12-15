export const emptyScene = JSON.stringify({
  type: 'excalidraw',
  version: 2,
  elements: [],
  appState: {},
  files: {},
});
const allowed = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'text',
  'arrow',
  'line',
  'freedraw',
  'image',
  'frame',
  'magicframe',
  'selection',
]);
export function validateElements(items: unknown) {
  if (!Array.isArray(items) || items.length > 10000) throw new Error('元素过多');
  const ids = new Set<string>();
  for (const el of items) {
    if (
      !el ||
      typeof el.id !== 'string' ||
      !el.id ||
      ids.has(el.id) ||
      !allowed.has(el.type) ||
      el.link ||
      el.customData?.embed
    )
      throw new Error('不支持外链或嵌入内容');
    ids.add(el.id);
    if (el.type === 'text' && (typeof el.text !== 'string' || el.text.length > 200000))
      throw new Error('文本无效');
    if (['line', 'arrow', 'freedraw'].includes(el.type) && !Array.isArray(el.points))
      throw new Error('路径无效');
    if (el.type === 'image' && typeof el.fileId !== 'string') throw new Error('图片标识无效');
    for (const key of ['x', 'y', 'width', 'height', 'angle'])
      if (
        !Number.isFinite(el[key] ?? (key === 'angle' ? 0 : NaN)) ||
        Math.abs(el[key] ?? 0) > 1000000
      )
        throw new Error('元素尺寸无效');
    for (const color of [el.backgroundColor, el.strokeColor])
      if (color && !/^(#[\da-f]{3,8}|transparent|[a-z]+|rgba?\([\d., %]+\))$/i.test(color))
        throw new Error('颜色无效');
    if (
      el.points &&
      (!Array.isArray(el.points) ||
        el.points.length > 50000 ||
        el.points.some(
          (p: number[]) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite),
        ))
    )
      throw new Error('路径无效');
  }
}
export function parseScene(text: string) {
  if (
    text.length > 24 * 1024 ** 2 ||
    (text.length > 8 * 1024 ** 2 && new Blob([text]).size > 24 * 1024 ** 2)
  )
    throw new Error('文档过大');
  const scene = JSON.parse(text);
  if (scene?.type !== 'excalidraw' || scene.version !== 2) throw new Error('白板格式无效');
  validateElements(scene.elements);
  const files = scene.files ?? {};
  if (Array.isArray(files) || typeof files !== 'object' || Object.keys(files).length > 64)
    throw new Error('附件过多');
  for (const [id, f] of Object.entries(files) as [
    string,
    { id: string; dataURL: string; mimeType: string },
  ][]) {
    if (
      !f ||
      id !== f.id ||
      !/^image\/(png|jpeg|webp|gif)$/.test(f.mimeType) ||
      typeof f.dataURL !== 'string' ||
      f.dataURL.length > 10 * 1024 ** 2 ||
      !f.dataURL.startsWith('data:' + f.mimeType + ';base64,') ||
      !/^data:image\/[a-z]+;base64,[a-z\d+/]+=*$/i.test(f.dataURL)
    )
      throw new Error('附件格式无效');
  }
  for (const el of scene.elements)
    if (el.type === 'image' && !Object.hasOwn(files, el.fileId)) throw new Error('图片缺失');
  const { viewBackgroundColor, scrollX, scrollY, zoom, gridSize } = scene.appState ?? {};
  const appState = {
    viewBackgroundColor:
      typeof viewBackgroundColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(viewBackgroundColor)
        ? viewBackgroundColor
        : '#ffffff',
    scrollX: Number.isFinite(scrollX) ? scrollX : 0,
    scrollY: Number.isFinite(scrollY) ? scrollY : 0,
    zoom: {
      value:
        typeof zoom?.value === 'number' && zoom.value >= 0.1 && zoom.value <= 30 ? zoom.value : 1,
    },
    gridSize: Number.isFinite(gridSize) && gridSize > 0 ? gridSize : null,
  };
  return { type: 'excalidraw', version: 2, elements: scene.elements, appState, files };
}
export async function readScene(file: File) {
  if (file.size > 24 * 1024 ** 2) throw new Error();
  return JSON.stringify(parseScene(await file.text()));
}
export interface BoardMount {
  scene: string;
  active: () => boolean;
  open: () => void;
  drop: (event: DragEvent) => void;
  theme: 'light' | 'dark';
  library: string;
  change: (scene: string) => void;
  save: (as: boolean) => void;
  updateLibrary: (json: string) => void;
  ready: () => void;
  warning: () => void;
}
export interface BoardRuntime {
  dispose(): void;
  theme(value: 'light' | 'dark'): void;
  image(format: string): Promise<Blob>;
  importLibrary(file: File): Promise<void>;
}
export type BoardWindow = Window & { mountBoard?: (options: BoardMount) => Promise<BoardRuntime> };
