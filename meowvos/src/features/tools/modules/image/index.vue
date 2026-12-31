<script setup lang="ts">
import { actionLabel, actionId } from '../../session/actionIds';
import { computed, inject, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import { imageActions as ops } from './actions';
import { OPEN_PREVIEW } from '@/contracts/files';
import { UiIcon, type UiIconName } from '@/shared/icons';
import { dismissToastKey, showToast, type ToastKind } from '@/shared/composables/useToast';
import ToolOverflowBar, { type ToolBarOption } from '../../components/ToolOverflowBar.vue';
import {
  useFileCommands,
  useToolCommands,
  useSelectedAction,
  confirmationKey,
  type Action,
} from '../../session/commands';
import MarkImage from '../../components/MarkImage.vue';
import { hex, rgbToHsl } from '../../shared/colors';
import { historyOf } from '../../session/history';
import {
  combine,
  cropRect,
  defaults,
  dimensions,
  mergeMetrics,
  paint,
  paletteStats,
  type Asset,
  type Recipe,
} from './paint';
import { encode, saveFiles, download, canvas } from '../../shared/files';
import { icoFromPng, sanitizeSvgFile, svgFromDataUrl } from '../../shared/svg';
import { move } from '../../shared/move';
import FileDrop from '../../components/FileDrop.vue';
import ImportFiles from '../../components/ImportFiles.vue';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  id?: string;
  action: string;
  active: boolean;
  shown?: boolean;
  incoming?: File;
}>();
const picker = ref<InstanceType<typeof ImportFiles>>();
const confirmTool = inject(confirmationKey, async () => false);
const emit = defineEmits<{ dirty: [boolean]; received: [boolean]; handoff: [File] }>();

const {
  state: items,
  commit,
  past,
  future,
  undo,
  redo,
} = historyOf<Asset[]>([], (v) => emit('dirty', v));

const index = ref(0),
  mode = ref(0),
  all = ref(false),
  layout = ref('vertical'),
  format = ref('webp'),
  quality = ref(0.85),
  keepFormat = ref(true),
  pickedFormat = ref('hex');

const zoom = ref(0),
  space = ref(false);
const stage = ref<HTMLElement>(),
  origCanvas = ref<HTMLCanvasElement>(),
  cropOverlay = ref<HTMLElement>(),
  video = ref<HTMLVideoElement>(),
  videoDuration = ref(0),
  url = ref(''),
  busy = ref(false),
  swatches = ref<{ color: string; percentage: number }[]>([]),
  pickedColor = ref(''),
  size = ref('');

const picked = ref<File[]>([]);
const thumbMap = new Map<File, string>();
const included = (a: Asset) => picked.value.includes(a.file);

const current = computed(() => items.value[index.value]);
const batch = computed(() =>
  all.value
    ? items.value
    : picked.value.length
      ? items.value.filter(included)
      : [5, 6, 9, 10].includes(mode.value)
        ? items.value
        : current.value
          ? [current.value]
          : [],
);

const shortLabels = [
  '裁剪',
  '尺寸调整',
  '圆角',
  '补边留白',
  '水印',
  '合并图片',
  '取色与主色',
  '压缩',
  '格式转换',
  '转 PDF',
  '合并 GIF',
  '视频转 GIF',
];

const gif = reactive({
  start: 0,
  end: 2,
  fps: 6,
  side: 480,
  loop: true,
  loopCount: 0,
  bg: '#ffffff',
});
const gifPreviewUrl = ref(''),
  gifBlob = shallowRef<Blob>(),
  gifSignature = ref('');

const pdfOpts = reactive({
  paper: 'auto' as 'auto' | 'a3' | 'a4' | 'a5' | 'letter',
  orientation: 'auto' as 'auto' | 'portrait' | 'landscape',
  fit: 'contain' as 'contain' | 'cover' | 'original',
  marginMm: 0,
  quality: 0.9,
});
const mergeCanvas = reactive({
  canvasW: 0,
  canvasH: 0,
  gap: 0,
  bg: '#ffffff',
  transparent: true,
});

const edit = reactive({
  ...defaults,
  corners: [...defaults.corners],
  margins: [...defaults.margins],
});
const keys: (keyof Recipe)[][] = [
  ['aspect', 'left', 'right', 'top', 'bottom'],
  ['width', 'height', 'percent', 'scaleMode', 'lockAspect', 'longest'],
  ['radius', 'corners', 'splitRadius', 'radiusUnit'],
  ['padding', 'margins', 'splitPadding', 'bg', 'transparent', 'gradEnd', 'gradAngle', 'bgOpacity'],
  [
    'logo',
    'position',
    'mark',
    'opacity',
    'angle',
    'tile',
    'ink',
    'fontSize',
    'logoScale',
    'tileGap',
  ],
];

const cropBox = reactive({ x: 0, y: 0, w: 100, h: 100 });
let generation = 0,
  dragIndex = -1,
  task = new AbortController(),
  cropDragging = false,
  layerDragging = false;

watch(
  () => [props.shown, props.action],
  () => {
    if (props.shown && props.action) {
      const found = ops.findIndex((a) => a === actionLabel('image', props.action!));
      if (found >= 0) mode.value = found;
    }
  },
  { immediate: true },
);
watch(
  () => props.active,
  (active) => {
    if (!active) {
      video.value?.pause();
      space.value = false;
    }
  },
);
watch(items, (list) => {
  picked.value = picked.value.filter((f) => list.some((a) => a.file === f));
  index.value = Math.max(0, Math.min(index.value, list.length - 1));
});
watch(
  [current, mode],
  () => {
    const r = current.value?.recipe ?? defaults;
    Object.assign(edit, r, {
      corners: [...r.corners],
      margins: [...r.margins],
      scaleMode: r.scaleMode ?? 'percent',
    });
    syncCropBox();
  },
  { immediate: true },
);

function syncCropBox() {
  if (!current.value || mode.value !== 0 || cropDragging) return;
  try {
    const rect = cropRect({ ...current.value, recipe: { ...edit } });
    Object.assign(cropBox, { x: rect.sx, y: rect.sy, w: rect.sw, h: rect.sh });
  } catch {
    // 输入中的非法裁剪数字保留由尺寸校验提示
  }
}
watch(() => [edit.left, edit.top, edit.right, edit.bottom, edit.aspect], syncCropBox);

function cloneBlobUrl(file: File) {
  let u = thumbMap.get(file);
  if (!u) {
    u = URL.createObjectURL(file);
    thumbMap.set(file, u);
  }
  return u;
}

async function rasterizeSvg(file: File): Promise<File> {
  const safe = await sanitizeSvgFile(file);
  const objUrl = URL.createObjectURL(safe);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('SVG 解码失败'));
      image.src = objUrl;
    });
    const w = Math.min(4096, img.naturalWidth || 1024),
      h = Math.min(4096, img.naturalHeight || 1024);
    const ctx = canvas(w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await encode(ctx.canvas, 'image/png');
    return new File([blob], file.name.replace(/\.svg$/i, '') + '.png', { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function notifyStatus(message: string, kind: ToastKind = 'info') {
  showToast(message, { kind, key: 'tools-image-status' });
}

async function add(files: File[]) {
  if (busy.value || !files.length) return;
  task = new AbortController();
  busy.value = true;
  const notes: string[] = [];
  const list = [...items.value];
  try {
    for (const rawFile of files) {
      task.signal.throwIfAborted();
      if (
        rawFile.size > 128 * 1024 ** 2 ||
        list.length >= 50 ||
        list.reduce((s, x) => s + x.file.size, rawFile.size) > 256 * 1024 ** 2
      ) {
        throw Error('请拆批：单个文件限 128 MiB，最多 50 张、合计 256 MiB');
      }
      if (rawFile.type.startsWith('video/')) {
        if (url.value && !(await confirmTool('替换当前视频？'))) continue;
        if (url.value) URL.revokeObjectURL(url.value);
        url.value = URL.createObjectURL(rawFile);
        mode.value = 11;
        clearGifPreview();
        emit('dirty', true);
        continue;
      }
      let file = rawFile;
      const isSvg = /^image\/svg\+xml$/i.test(rawFile.type) || /\.svg$/i.test(rawFile.name);
      const accepted =
        /^image\/(png|jpeg|webp|gif|avif|bmp|heic|heif|tiff?)$/i.test(rawFile.type) ||
        /\.(png|jpe?g|webp|gif|avif|bmp|heic|heif|tiff?)$/i.test(rawFile.name);
      if (!isSvg && !accepted) {
        notes.push('不支持 ' + rawFile.name);
        continue;
      }
      try {
        if (isSvg) file = await rasterizeSvg(rawFile);
        const bitmap = await createImageBitmap(file);
        const { width: w, height: h } = bitmap;
        bitmap.close();
        if (w * h > 32000000) throw Error();
        const recipe: Recipe = {
          ...defaults,
          corners: [...defaults.corners],
          margins: [...defaults.margins],
        };
        list.push({ file, w, h, recipe });
        cloneBlobUrl(file);
      } catch {
        notes.push('无法解码或超过 3200 万像素 · ' + rawFile.name);
      }
    }
  } catch (e) {
    notes.push(e instanceof Error ? e.message : String(e));
  } finally {
    if (notes.length && !task.signal.aborted) notifyStatus(notes.join('；'), 'warning');
    if (!task.signal.aborted && list.length > items.value.length) {
      if (mode.value === 11 && !url.value) mode.value = 0;
      commit(list);
      track(ops[mode.value]);
    }
    busy.value = false;
  }
}

watch(
  () => props.incoming,
  async (file) => {
    if (file) {
      const before = items.value.length,
        oldUrl = url.value;
      await add([file]);
      emit('received', items.value.length > before || oldUrl !== url.value);
    }
  },
  { immediate: true },
);

function position(key: 'x' | 'y' | 'zoom', e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  const min = key === 'zoom' ? 1 : -16000;
  if (!Number.isInteger(value) || value < min || value > 16000) {
    notifyStatus('图层坐标范围为 -16000 到 16000（可为负数）', 'warning');
    return;
  }
  commit(items.value.map((a) => (a === current.value ? { ...a, [key]: value } : a)));
}

function reorder(i: number) {
  if (dragIndex < 0 || busy.value || i === dragIndex) return;
  commit(move(items.value, dragIndex, i));
  index.value = i;
  dragIndex = -1;
}
function moveLayer(delta: number) {
  const next = index.value + delta;
  if (next < 0 || next >= items.value.length) return;
  commit(move(items.value, index.value, next));
  index.value = next;
}
function removeAt(i: number) {
  commit(items.value.filter((_, k) => k !== i));
  notifyStatus('已移除该素材');
}

function edited() {
  const k = keys[mode.value] ?? [];
  if (!k.length) return items.value;
  const delta = Object.fromEntries(
    k.map((key) => [key, Array.isArray(edit[key]) ? [...edit[key]!] : edit[key]]),
  ) as Partial<Recipe>;
  const targets = new Set(batch.value);
  return items.value.map((a) => (targets.has(a) ? { ...a, recipe: { ...a.recipe, ...delta } } : a));
}
watch([edit, quality, format, keepFormat, layout, mergeCanvas, gif, pdfOpts], () => {
  if (items.value.length || url.value) emit('dirty', true);
});
function applyToBatch() {
  try {
    const next = edited();
    next.forEach(dimensions);
    commit(next);
    notifyStatus(`已应用到 ${batch.value.length} 张素材（可用撤销还原）`, 'success');
  } catch (e) {
    notifyStatus(e instanceof Error ? e.message : String(e), 'error');
  }
}

function mergeOptions() {
  return {
    canvasW: mergeCanvas.canvasW,
    canvasH: mergeCanvas.canvasH,
    gap: mergeCanvas.gap,
    bg: mergeCanvas.transparent ? undefined : mergeCanvas.bg,
    transparent: mergeCanvas.transparent,
  };
}

watch(
  [
    items,
    picked,
    all,
    () => !!zoom.value,
    mode,
    layout,
    format,
    quality,
    keepFormat,
    mergeCanvas,
    () => props.active,
    edit,
    index,
  ],
  async (_, __, cleanup) => {
    const id = ++generation;
    let stale = false;
    cleanup(() => {
      stale = true;
    });
    if (mode.value === 11) return;
    if (!current.value) {
      stage.value?.replaceChildren();
      swatches.value = [];
      size.value = '';
      return;
    }
    try {
      await new Promise((resolve) => setTimeout(resolve, 90));
      if (stale) return;
      if (mode.value === 0 && current.value) {
        const target = origCanvas.value;
        if (target) {
          const c = await drawOriginal(current.value);
          if (stale || id !== generation) return;
          target.width = c.width;
          target.height = c.height;
          target.getContext('2d')!.drawImage(c, 0, 0);
        }
        swatches.value = [];
        const found = edited().find((a) => a.file === current.value?.file) ?? current.value;
        const dim = dimensions(found);
        size.value = `裁剪后 ${dim.sw} × ${dim.sh} px · 原图 ${current.value.w} × ${current.value.h}`;
        return;
      }
      const previewItems = edited();
      const batchSet = new Set(batch.value.map((b) => b.file));
      const previewList = previewItems.filter((a) => batchSet.has(a.file));
      const active = previewItems.find((a) => a.file === current.value?.file) ?? previewItems[0]!;
      const jpeg =
        format.value === 'jpeg' ||
        (mode.value === 7 && keepFormat.value && /jpe?g/i.test(active.file.type));
      const c =
        mode.value === 5
          ? await combine(
              previewList,
              layout.value,
              jpeg,
              zoom.value ? Infinity : 1100,
              mergeOptions(),
            )
          : await paint(active, jpeg, zoom.value ? Infinity : 1100);
      if (stale || id !== generation) return;
      stage.value?.replaceChildren(c);
      swatches.value = paletteStats(c);
      if (mode.value === 5) {
        const m = mergeMetrics(previewList, layout.value, mergeOptions());
        size.value = `输出画布 ${m.w} × ${m.h} px（预览 ${c.width}×${c.height}）`;
      } else {
        const dim = dimensions(active);
        size.value = `${dim.width} × ${dim.height} px · 原图 ${Math.ceil(active.file.size / 1024)} KB`;
      }
      if ([7, 8].includes(mode.value) && active.w * active.h <= 24000000) {
        const previewItem = previewItems.find((a) => a.file === active.file) ?? active;
        const fmt =
          mode.value === 7 && keepFormat.value
            ? mimeFor(previewItem.file.type).format
            : format.value;
        const { blob } = await encodeCanvas(
          await paint(previewItem, fmt === 'jpeg'),
          fmt,
          quality.value,
        );
        if (id === generation) {
          size.value += ` → 预计导出 ${Math.ceil(blob.size / 1024)} KB · ${blob.size <= active.file.size ? '减少' : '增加'}${Math.round(Math.abs(1 - blob.size / Math.max(1, active.file.size)) * 100)}%`;
        }
      }
    } catch (e) {
      if (id === generation) {
        notifyStatus(e instanceof Error ? e.message : String(e), 'error');
      }
    }
  },
  { immediate: true },
);

async function drawOriginal(a: Asset) {
  const maxSide = zoom.value && a.w * a.h <= 24000000 ? Infinity : 1100;
  const scale = Math.min(1, maxSide / Math.max(a.w, a.h));
  const ctx = canvas(a.w * scale, a.h * scale);
  const bitmap = await createImageBitmap(a.file);
  try {
    ctx.drawImage(bitmap, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return ctx.canvas;
  } finally {
    bitmap.close();
  }
}

/* ---------- 画布拖拽裁剪 ---------- */
type CropDragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';
let cropStart:
  { clientX: number; clientY: number; x: number; y: number; w: number; h: number } | undefined;

function startCropDrag(e: PointerEvent, kind: CropDragMode) {
  if (mode.value !== 0 || !current.value || busy.value) return;
  e.preventDefault();
  e.stopPropagation();
  cropDragging = true;
  cropStart = {
    clientX: e.clientX,
    clientY: e.clientY,
    x: cropBox.x,
    y: cropBox.y,
    w: cropBox.w,
    h: cropBox.h,
  };
  const moveFn = (ev: PointerEvent) => onCropMove(ev, kind);
  const upFn = () => {
    cropDragging = false;
    cropStart = undefined;
    window.removeEventListener('pointermove', moveFn);
    window.removeEventListener('pointerup', upFn);
  };
  window.addEventListener('pointermove', moveFn);
  window.addEventListener('pointerup', upFn);
}
function onCropMove(ev: PointerEvent, kind: CropDragMode) {
  if (!cropStart || !cropOverlay.value || !current.value) return;
  const rect = cropOverlay.value.getBoundingClientRect();
  const ratioX = current.value.w / Math.max(1, rect.width),
    ratioY = current.value.h / Math.max(1, rect.height);
  const dx = (ev.clientX - cropStart.clientX) * ratioX,
    dy = (ev.clientY - cropStart.clientY) * ratioY;
  let { x, y, w, h } = cropStart;
  if (kind === 'move') {
    x = Math.max(0, Math.min(current.value.w - w, x + dx));
    y = Math.max(0, Math.min(current.value.h - h, y + dy));
  } else {
    const minSize = 8;
    let right = x + w,
      bottom = y + h;
    if (kind.includes('w')) x = Math.max(0, Math.min(right - minSize, x + dx));
    if (kind.includes('e')) right = Math.min(current.value.w, Math.max(x + minSize, x + w + dx));
    if (kind.includes('n')) y = Math.max(0, Math.min(bottom - minSize, y + dy));
    if (kind.includes('s')) bottom = Math.min(current.value.h, Math.max(y + minSize, y + h + dy));
    w = right - x;
    h = bottom - y;
    if (edit.aspect > 0) {
      h = w / edit.aspect;
      if (y + h > current.value.h) {
        h = current.value.h - y;
        w = h * edit.aspect;
      }
      if (kind.includes('n')) y = Math.max(0, bottom - h);
    }
  }
  cropBox.x = Math.round(x);
  cropBox.y = Math.round(y);
  cropBox.w = Math.max(1, Math.round(w));
  cropBox.h = Math.max(1, Math.round(h));
  edit.left = cropBox.x;
  edit.top = cropBox.y;
  edit.right = Math.max(0, current.value.w - cropBox.x - cropBox.w);
  edit.bottom = Math.max(0, current.value.h - cropBox.y - cropBox.h);
}

/* ---------- 自由合并画布图层拖动 ---------- */
function startLayerDrag(e: PointerEvent) {
  if (mode.value !== 5 || layout.value !== 'free' || !current.value || layerDragging) return;
  if (!(e.target instanceof HTMLCanvasElement)) return;
  e.preventDefault();
  const canvasEl = e.target;
  const metrics = mergeMetrics(items.value, layout.value, mergeOptions());
  const scale = metrics.w / canvasEl.getBoundingClientRect().width;
  const base = items.value.map((item) => ({ ...item }));
  const target = base[index.value]!;
  const startX = target.x ?? (index.value + 1) * 24,
    startY = target.y ?? (index.value + 1) * 24;
  const clientX = e.clientX,
    clientY = e.clientY;
  layerDragging = true;
  const live: Asset[] = base.map((a, i) => ({ ...a, recipe: { ...a.recipe } }));
  const moveFn = (ev: PointerEvent) => {
    live[index.value] = {
      ...live[index.value]!,
      x: Math.round(startX + (ev.clientX - clientX) * scale),
      y: Math.round(startY + (ev.clientY - clientY) * scale),
    };
    void renderLiveMerge(live);
  };
  const upFn = () => {
    layerDragging = false;
    window.removeEventListener('pointermove', moveFn);
    window.removeEventListener('pointerup', upFn);
    commit(live.map((a, i) => ({ ...base[i]!, ...live[i]! })));
  };
  window.addEventListener('pointermove', moveFn);
  window.addEventListener('pointerup', upFn);
}
async function renderLiveMerge(list: Asset[]) {
  if (mode.value !== 5) return;
  const id = ++generation;
  try {
    const jpeg = format.value === 'jpeg';
    const c = await combine(list, layout.value, jpeg, zoom.value ? Infinity : 1100, mergeOptions());
    if (id === generation) stage.value?.replaceChildren(c);
  } catch {
    // 拖动过程中尺寸暂时越界时忽略
  }
}

function sample(e: MouseEvent) {
  if (!(e.target instanceof HTMLCanvasElement) || mode.value !== 6) return;
  const c = e.target,
    r = c.getBoundingClientRect();
  const x = Math.max(
      0,
      Math.min(c.width - 1, Math.floor(((e.clientX - r.left) * c.width) / r.width)),
    ),
    y = Math.max(
      0,
      Math.min(c.height - 1, Math.floor(((e.clientY - r.top) * c.height) / r.height)),
    );
  const [a, b, d] = c.getContext('2d')!.getImageData(x, y, 1, 1).data;
  pickedColor.value = hex(a, b, d);
  notifyStatus(`已吸取坐标 (${x}, ${y}) 的颜色`);
}

async function copyText(text: string, label = text) {
  try {
    await navigator.clipboard.writeText(text);
    notifyStatus('已复制 ' + label, 'success');
  } catch {
    notifyStatus('复制失败，色值为 ' + text, 'error');
  }
}

function mimeFor(fileType: string): { mime: string; format: string } {
  if (fileType.includes('png')) return { mime: 'image/png', format: 'png' };
  if (fileType.includes('jpeg')) return { mime: 'image/jpeg', format: 'jpeg' };
  return { mime: 'image/webp', format: 'webp' };
}

async function encodeCanvas(
  c: HTMLCanvasElement,
  fmt: string,
  q: number,
): Promise<{ blob: Blob; ext: string }> {
  if (fmt === 'ico') {
    const png = new Uint8Array(await (await encode(c, 'image/png')).arrayBuffer());
    const bytes = icoFromPng(png, c.width, c.height);
    return { blob: new Blob([new Uint8Array(bytes)], { type: 'image/x-icon' }), ext: 'ico' };
  }
  if (fmt === 'svg') {
    const png = await encode(c, 'image/png');
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(Error('读取图片失败'));
      reader.readAsDataURL(png);
    });
    const svg = svgFromDataUrl(dataUrl, c.width, c.height);
    return { blob: new Blob([svg], { type: 'image/svg+xml' }), ext: 'svg' };
  }
  const mime = 'image/' + fmt;
  return { blob: await encode(c, mime, q), ext: fmt };
}

function keepGifRange() {
  if (gif.start >= gif.end) gif.end = Math.min(videoDuration.value || 30, gif.start + 0.5);
}

function clearGifPreview() {
  if (gifPreviewUrl.value) URL.revokeObjectURL(gifPreviewUrl.value);
  gifPreviewUrl.value = '';
  gifBlob.value = undefined;
  gifSignature.value = '';
}

function currentGifSig(selected: Asset[]) {
  return JSON.stringify([
    gif,
    selected.map((a) => [a.file.name, a.file.size, a.file.lastModified]),
    url.value,
  ]);
}

async function buildGif(selected: Asset[], signal: AbortSignal) {
  const sig = currentGifSig(selected);
  if (gifBlob.value && gifSignature.value === sig) return gifBlob.value;
  const { animate } = await import('./export');
  if (mode.value === 11 && (!video.value || !video.value.videoWidth)) throw Error('视频尚未就绪');
  video.value?.pause();
  const result = await animate(
    selected,
    mode.value === 11 ? video.value : undefined,
    gif,
    signal,
    (s) => notifyStatus(s),
  );
  signal.throwIfAborted();
  clearGifPreview();
  gifBlob.value = result;
  gifSignature.value = sig;
  gifPreviewUrl.value = URL.createObjectURL(result);
  return result;
}

async function previewGif() {
  busy.value = true;
  task = new AbortController();
  try {
    const blob = await buildGif(batch.value, task.signal);
    notifyStatus(
      `已生成 GIF 预览（${Math.ceil(blob.size / 1024)} KB），点击「导出 GIF」即可下载`,
      'success',
    );
  } catch (e) {
    notifyStatus(
      task.signal.aborted ? '已取消' : e instanceof Error ? e.message : String(e),
      task.signal.aborted ? 'info' : 'error',
    );
  } finally {
    busy.value = false;
  }
}

async function save(handoff = false, preview = false) {
  if (busy.value) return;
  busy.value = true;
  task = new AbortController();
  const { signal } = task;
  const previewItems = edited();
  const batchFiles = new Set(batch.value.map((a) => a.file));
  const selected = previewItems.filter((a) => batchFiles.has(a.file));
  try {
    if (mode.value === 9) {
      const { documentFrom } = await import('./export');
      const file = await documentFrom(selected, pdfOpts, signal);
      signal.throwIfAborted();
      if (handoff) {
        emit('handoff', file);
        return;
      }
      download(file, file.name);
    } else if (mode.value >= 10) {
      const result = await buildGif(selected, signal);
      signal.throwIfAborted();
      download(result, 'animation.gif');
    } else {
      const files: { blob: Blob; name: string }[] = [];
      if (mode.value === 5) {
        const c = await combine(
          selected,
          layout.value,
          format.value === 'jpeg',
          Infinity,
          mergeOptions(),
        );
        const out = await encodeCanvas(c, format.value, quality.value);
        files.push({ blob: out.blob, name: `merged.${out.ext}` });
      } else {
        for (const [i, item] of selected.entries()) {
          signal.throwIfAborted();
          notifyStatus('处理 ' + (i + 1) + ' / ' + selected.length);
          const fmt =
            mode.value === 7 && keepFormat.value ? mimeFor(item.file.type).format : format.value;
          const c = await paint(item, fmt === 'jpeg');
          const out = await encodeCanvas(c, fmt, quality.value);
          files.push({
            blob: out.blob,
            name: `${i + 1}-${item.file.name.replace(/\.[^.]+$/, '')}.${out.ext}`,
          });
        }
      }
      signal.throwIfAborted();
      if (preview && openPreview && files[0]) {
        const { blob, name } = files[0];
        await openPreview(new File([blob], name, { type: blob.type }));
        return;
      }
      await saveFiles(files, 'images', signal);
    }
    track(ops[mode.value]);
    notifyStatus('已开始下载', 'success');
    if (selected.length === items.value.length && !url.value) emit('dirty', false);
  } catch (e) {
    notifyStatus(
      signal.aborted ? '已取消' : e instanceof Error ? e.message : String(e),
      signal.aborted ? 'info' : 'error',
    );
  } finally {
    busy.value = false;
  }
}

function selectedColorValue() {
  const base = pickedColor.value || swatches.value[0]?.color || '#000000';
  if (pickedFormat.value === 'hex') return base;
  const hexBody = base.slice(1);
  const r = parseInt(hexBody.slice(0, 2), 16),
    g = parseInt(hexBody.slice(2, 4), 16),
    b = parseInt(hexBody.slice(4, 6), 16);
  if (pickedFormat.value === 'rgb') return `rgb(${r}, ${g}, ${b})`;
  const hsl = rgbToHsl(r, g, b);
  return `hsl(${Math.round(hsl.h)}, ${Math.round(hsl.s * 100)}%, ${Math.round(hsl.l * 100)}%)`;
}

function setRatio(value: number) {
  edit.aspect = value;
  if (value > 0 && current.value) {
    // 切换比例时先清除旧裁边，让居中比例框基于完整原图计算
    edit.left = edit.right = edit.top = edit.bottom = 0;
    syncCropBox();
  }
}

onBeforeUnmount(() => {
  generation++;
  dismissToastKey('tools-image-status');
  task.abort();
  clearGifPreview();
  if (url.value) URL.revokeObjectURL(url.value);
  for (const u of thumbMap.values()) URL.revokeObjectURL(u);
  thumbMap.clear();
});
const openPreview = inject(OPEN_PREVIEW, undefined);
const ready = computed(() => (mode.value === 11 ? !!url.value : !!current.value));
const inspector = ref(false),
  original = ref(false),
  pan = reactive({ x: 0, y: 0 });
const canPreview = computed(
  () =>
    !!openPreview &&
    mode.value < 9 &&
    (mode.value === 5 ? batch.value.length > 0 : batch.value.length === 1) &&
    !busy.value,
);
function scale(n: number) {
  zoom.value = Math.max(0, Math.min(4, n));
  pan.x = pan.y = 0;
}
watch([mode, index], () => {
  scale(0);
  original.value = false;
});
function drag(e: PointerEvent) {
  if (!space.value) return;
  e.preventDefault();
  e.stopPropagation();
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  el.onpointermove = (p) => {
    pan.x += p.movementX;
    pan.y += p.movementY;
  };
  el.onlostpointercapture = () => {
    el.onpointermove = null;
  };
}
function spaceKey(e: KeyboardEvent) {
  if (e.code !== 'Space') return;
  if (e.type === 'keyup') {
    space.value = false;
    return;
  }
  if (
    !props.active ||
    !current.value ||
    mode.value === 11 ||
    (e.target as HTMLElement)?.closest?.('input,textarea,button,select,[contenteditable]')
  )
    return;
  e.preventDefault();
  space.value = true;
}
function release() {
  space.value = false;
}
window.addEventListener('keydown', spaceKey);
window.addEventListener('keyup', spaceKey);
window.addEventListener('blur', release);
onBeforeUnmount(() => {
  window.removeEventListener('keydown', spaceKey);
  window.removeEventListener('keyup', spaceKey);
  window.removeEventListener('blur', release);
});
const groups = [
  ['编辑', [0, 1, 2, 3, 4]],
  ['转换', [7, 8, 9]],
  ['合成', [5, 10, 11]],
  ['分析', [6]],
] as const;
const groupLabels = new Map<number, string>();
groups.forEach(([label, ids]) => ids.forEach((i) => groupLabels.set(i, label)));
// 原先固定的 4 个主按钮保持在前，其余选项按序接上；宽度不足时从尾部收入“更多”。
const toolbarOrder = [0, 1, 7, 8, 2, 3, 4, 5, 6, 9, 10, 11];
const modeIcons: UiIconName[] = [
  'crop',
  'resize',
  'rounded-square',
  'fit-window',
  'droplet',
  'files',
  'palette',
  'compress',
  'convert',
  'pdf',
  'gif',
  'film',
];
const toolbarItems = computed<ToolBarOption[]>(() =>
  toolbarOrder.map((i) => {
    const id = actionId('image', ops[i]!)!;
    return {
      id,
      label: shortLabels[i]!,
      menuLabel: groupLabels.get(i) + ' · ' + shortLabels[i],
      icon: modeIcons[i]!,
      action: [id, ops[i]!, () => choose(i), !busy.value],
      pressed: mode.value === i,
      title: ops[i],
    };
  }),
);
const activeActionId = computed(() => actionId('image', ops[mode.value]!));
function choose(i: number) {
  mode.value = i;
  track(ops[i]);
}
useSelectedAction(props, () => ops[mode.value] ?? '');
const actions = () =>
  ops.map((op, i): Action => [actionId('image', op)!, op, () => choose(i), !busy.value]);
const track = useToolCommands(props, () => [
  ...actions(),
  ['add', '添加文件', () => picker.value?.open(), !busy.value, 'file'],
  ['preview', '在预览中打开', () => save(false, true), canPreview.value, 'file'],
  ...(
    [
      ['zoom-in', '放大', () => scale((zoom.value || 1) + 0.25)],
      ['zoom-out', '缩小', () => scale(Math.max(0.25, (zoom.value || 1) - 0.25))],
      ['actual-size', '实际尺寸', () => scale(1)],
      ['fit', '适应窗口', () => scale(0)],
    ] as Action[]
  ).map(([id, label, fn]): Action => [id, label, fn, !!current.value && mode.value !== 11, 'view']),
]);
useFileCommands(
  props,
  busy,
  () => (mode.value === 11 ? !!url.value : !!batch.value.length),
  () => save(),
  { past, future, undo, redo },
);
</script>

<template>
  <nav class="img-op-nav bar tool-toolbar" aria-label="图片操作">
    <ToolOverflowBar :items="toolbarItems" :active-id="activeActionId" />
    <span style="flex: 1" data-toolbar-spacer />
    <ImportFiles
      v-if="ready"
      ref="picker"
      label="添加"
      :primary="false"
      accept="image/*,video/*,.svg,.heic,.heif,.tif,.tiff"
      multiple
      :disabled="busy"
      @files="add"
    />
    <button
      v-if="ready"
      class="inspector-toggle"
      :aria-expanded="inspector"
      @click="inspector = !inspector"
    >
      参数
    </button>
    <button v-if="busy" @click="task.abort()">取消</button>
    <button
      v-else-if="ready"
      class="primary"
      :disabled="mode === 11 ? !url : !batch.length"
      @click="save()"
    >
      导出{{
        mode >= 10
          ? ' GIF'
          : mode === 9
            ? ' PDF'
            : ' ' + (mode === 7 && keepFormat ? '图片' : format.toUpperCase())
      }}
    </button>
  </nav>
  <div class="img-workspace" :class="{ unloaded: !ready }">
    <div class="img-main" :class="{ empty: !ready }">
      <div class="img-preview-col">
        <div v-if="items.length && mode !== 11" class="strip">
          <div
            v-for="(a, i) in items"
            :key="a.file.name + ':' + a.file.lastModified"
            class="thumb-card"
            :class="{ active: index === i }"
            :draggable="!busy"
            @dragstart.stop="dragIndex = i"
            @dragend="dragIndex = -1"
            @dragover.prevent.stop
            @drop.prevent.stop="reorder(i)"
          >
            <label class="thumb-check">
              <input
                :checked="included(a)"
                type="checkbox"
                :disabled="busy || all"
                :aria-label="'选择第 ' + (i + 1) + ' 张'"
                @change="
                  picked = included(a) ? picked.filter((f) => f !== a.file) : [...picked, a.file]
                "
              />
            </label>
            <button type="button" class="thumb-open" :title="a.file.name" @click="index = i">
              <img :src="cloneBlobUrl(a.file)" alt="" class="thumb-img" />
              <small>{{ i + 1 }} · {{ a.file.name }}</small>
            </button>
            <button
              type="button"
              class="thumb-del"
              title="移除该张"
              :disabled="busy"
              @click="removeAt(i)"
            >
              ×
            </button>
          </div>
        </div>

        <div
          class="stage"
          :style="{ '--pan': 'translate(' + pan.x + 'px,' + pan.y + 'px)', '--zoom': zoom || 1 }"
          :class="[{ 'drop-border': !ready, actual: zoom > 0, compare: original, panning: space }]"
          @keydown.space.self.prevent="space = true"
          @keyup.space="space = false"
          @blur="space = false"
          @pointerdown.capture="drag"
          tabindex="0"
          @dragover.prevent.stop
          @drop.prevent.stop="add(Array.from($event.dataTransfer?.files ?? []))"
          @paste.stop="add(Array.from($event.clipboardData?.files ?? []))"
        >
          <template v-if="mode === 11 && url">
            <video
              ref="video"
              :src="url"
              muted
              controls
              @loadedmetadata="
                videoDuration = video!.duration;
                gif.end = Math.min(video!.duration, 3);
                if (gif.end <= gif.start) gif.start = 0;
              "
              @error="notifyStatus('无法解码，请换用浏览器支持的视频格式', 'error')"
            />
            <div v-if="gifPreviewUrl" class="gif-preview-overlay">
              <img :src="gifPreviewUrl" alt="GIF 动图预览" />
            </div>
          </template>
          <div v-else-if="mode !== 11 && current && mode === 0" class="crop-stage">
            <div
              class="crop-box-wrap"
              :style="{
                width: `min(${current.w}px, ${((50 * current.w) / current.h).toFixed(1)}vh, 100%)`,
              }"
            >
              <canvas ref="origCanvas" class="orig-canvas" />
              <div
                ref="cropOverlay"
                class="crop-overlay"
                :style="{
                  left: (cropBox.x / current.w) * 100 + '%',
                  top: (cropBox.y / current.h) * 100 + '%',
                  width: (cropBox.w / current.w) * 100 + '%',
                  height: (cropBox.h / current.h) * 100 + '%',
                }"
                @pointerdown="startCropDrag($event, 'move')"
              >
                <span
                  v-for="corner in ['nw', 'ne', 'sw', 'se'] as const"
                  :key="corner"
                  class="crop-handle"
                  :class="corner"
                  @pointerdown="startCropDrag($event, corner)"
                />
              </div>
            </div>
          </div>
          <div
            v-else-if="mode !== 11 && current"
            ref="stage"
            class="painting"
            :class="{ grab: mode === 5 && layout === 'free', crosshair: mode === 6 }"
            @click="sample"
            @pointerdown="startLayerDrag"
          />
          <FileDrop
            v-else
            :type="mode === 11 ? 'video' : 'image'"
            :accept="mode === 11 ? 'video/*' : 'image/*,.heic,.heif,.tif,.tiff'"
            multiple
            :disabled="busy"
            @files="add"
          />
          <img
            v-if="original && current"
            class="original"
            :src="thumbMap.get(current.file)"
            alt="原图"
          />

          <!-- stage 在非裁剪模式直接替换子元素，裁剪画布通过独立挂载保持 -->
        </div>

        <div v-if="ready && mode !== 11" class="bar">
          <button title="缩小" @click="scale(Math.max(0.25, (zoom || 1) - 0.25))">−</button>
          <button title="实际尺寸" @click="scale(1)">
            {{ zoom ? Math.round(zoom * 100) + '%' : '1:1' }}
          </button>
          <button title="放大" @click="scale((zoom || 1) + 0.25)">＋</button>
          <button @click="scale(0)">适应窗口</button
          ><button :aria-pressed="original" @click="original = !original">原图</button>
          <button v-if="canPreview" @click="save(false, true)">在预览中打开</button>
        </div>
        <footer v-if="ready" class="tool-statusbar">
          <span v-if="ready && mode !== 11" class="hint">{{ size }}</span>
          <span v-if="items.length && mode !== 11" class="hint"
            >已选择 {{ batch.length }} / {{ items.length }} 张</span
          >
        </footer>
      </div>

      <aside v-if="ready" class="img-params" :class="{ expanded: inspector }">
        <fieldset
          v-if="mode === 11 ? url : items.length"
          :disabled="busy"
          class="tool-card params-card"
        >
          <div class="tool-card-head">
            <span>{{ ops[mode] }}</span>
            <label v-if="mode < 9" class="scope-toggle">
              <input v-model="all" type="checkbox" />应用到全部
            </label>
          </div>

          <!-- 0 裁剪 -->
          <template v-if="mode === 0">
            <label class="param-line">
              裁剪比例
              <select
                :value="edit.aspect"
                aria-label="裁剪比例"
                @change="setRatio(Number(($event.target as HTMLSelectElement).value))"
              >
                <option :value="0">自由比例</option>
                <option
                  v-for="ratio in [
                    [1, 1],
                    [4, 3],
                    [3, 4],
                    [16, 9],
                    [9, 16],
                    [3, 2],
                    [2, 3],
                    [5, 4],
                    [21, 9],
                    [4, 5],
                  ]"
                  :key="ratio.join()"
                  :value="ratio[0]! / ratio[1]!"
                >
                  {{ ratio.join(' ∶ ') }}
                </option>
              </select>
            </label>
            <div class="param-group">
              <small class="hint">常用场景</small>
              <div class="bar">
                <button
                  v-for="preset in [
                    ['微信头像', 1],
                    ['朋友圈', 4 / 3],
                    ['小红书', 3 / 4],
                    ['抖音', 9 / 16],
                    ['Instagram', 4 / 5],
                  ]"
                  :key="preset[0]"
                  type="button"
                  class="mini-chip"
                  @click="setRatio(Number(preset[1]))"
                >
                  {{ preset[0] }}
                </button>
              </div>
            </div>
            <div class="grid-2">
              <label
                v-for="(name, k) in { left: '左裁', right: '右裁', top: '上裁', bottom: '下裁' }"
                :key="k"
              >
                {{ name }}<input v-model.number="edit[k]" type="number" min="0" /> px
              </label>
            </div>
            <div class="bar">
              <button type="button" @click="edit.left = edit.right = edit.top = edit.bottom = 0">
                重置裁剪框
              </button>
              <button type="button" class="primary" :disabled="!batch.length" @click="applyToBatch">
                应用到 {{ batch.length }} 张
              </button>
            </div>
            <small class="hint">直接拖动预览中的裁剪框或四角手柄，无需先点应用即可导出</small>
          </template>

          <!-- 1 尺寸 -->
          <template v-if="mode === 1">
            <label class="param-line"
              >缩放方式
              <select v-model="edit.scaleMode" aria-label="缩放方式">
                <option value="percent">百分比</option>
                <option value="fixed">固定宽高</option>
                <option value="longest">最长边</option>
              </select>
            </label>
            <label v-if="edit.scaleMode === 'percent'" class="param-line">
              百分比<input v-model.number="edit.percent" type="number" min="1" max="1000" /> %
            </label>
            <template v-if="edit.scaleMode === 'fixed'">
              <div class="grid-2">
                <label>宽<input v-model.number="edit.width" type="number" min="1" /></label>
                <label>高<input v-model.number="edit.height" type="number" min="1" /></label>
              </div>
              <label
                ><input
                  v-model="edit.lockAspect"
                  type="checkbox"
                />锁定宽高比（任一方向留空按另一边等比）</label
              >
            </template>
            <label v-if="edit.scaleMode === 'longest'" class="param-line">
              最长边<input v-model.number="edit.longest" type="number" min="16" max="100000" /> px
            </label>
            <div class="bar">
              <button type="button" class="primary" :disabled="!batch.length" @click="applyToBatch">
                应用到 {{ batch.length }} 张
              </button>
            </div>
          </template>

          <!-- 2 圆角 -->
          <template v-if="mode === 2">
            <label class="param-line"
              >单位
              <select v-model="edit.radiusUnit">
                <option value="px">像素 px</option>
                <option value="%">百分比 %</option>
              </select>
            </label>
            <label><input v-model="edit.splitRadius" type="checkbox" />四角独立设置</label>
            <div class="grid-2">
              <label
                v-if="edit.splitRadius"
                v-for="(label, i) in ['左上', '右上', '右下', '左下']"
                :key="i"
              >
                {{ label }}<input v-model.number="edit.corners[i]" type="number" min="0" />
              </label>
              <label v-else
                >圆角半径<input v-model.number="edit.radius" type="number" min="0" />{{
                  edit.radiusUnit
                }}</label
              >
            </div>
            <div class="bar">
              <button type="button" class="primary" :disabled="!batch.length" @click="applyToBatch">
                应用到 {{ batch.length }} 张
              </button>
            </div>
          </template>

          <!-- 3 留白 -->
          <template v-if="mode === 3">
            <label><input v-model="edit.splitPadding" type="checkbox" />独立四边边距</label>
            <div class="grid-2">
              <label
                v-if="edit.splitPadding"
                v-for="(label, i) in ['上', '右', '下', '左']"
                :key="i"
              >
                {{ label }}<input v-model.number="edit.margins[i]" type="number" min="0" /> px
              </label>
              <label v-else
                >四边留白<input v-model.number="edit.padding" type="number" min="0" /> px</label
              >
            </div>
            <label
              ><input v-model="edit.transparent" type="checkbox" />透明背景（导出 PNG/WebP
              生效）</label
            >
            <div class="param-line">
              起始色<input v-model="edit.bg" type="color" aria-label="背景色" />
              <label
                >渐变结束<input v-model="edit.gradEnd" type="color" aria-label="渐变结束色"
              /></label>
              <button v-if="edit.gradEnd" type="button" @click="edit.gradEnd = ''">取消渐变</button>
            </div>
            <label v-if="edit.gradEnd" class="param-line"
              >渐变方向
              <select v-model.number="edit.gradAngle">
                <option :value="0">从左到右</option>
                <option :value="90">从上到下</option>
                <option :value="180">从右到左</option>
                <option :value="270">从下到上</option>
              </select>
            </label>
            <label class="param-line"
              >背景不透明度 {{ Math.round(edit.bgOpacity * 100) }}%
              <input v-model.number="edit.bgOpacity" type="range" min="0" max="1" step="0.05" />
            </label>
            <div class="bar">
              <button type="button" class="primary" :disabled="!batch.length" @click="applyToBatch">
                应用到 {{ batch.length }} 张
              </button>
            </div>
          </template>

          <!-- 4 水印 -->
          <template v-if="mode === 4">
            <MarkImage v-model="edit.logo" />
            <input
              v-model="edit.mark"
              class="full-input"
              aria-label="图片水印文字"
              placeholder="水印文字（可与 Logo 同时使用）"
            />
            <div class="param-line">
              九宫格位置
              <div class="op-grid-9" role="group" aria-label="水印九宫格位置">
                <button
                  v-for="(pos, idx) in ['tl', 'tc', 'tr', 'ml', 'center', 'mr', 'bl', 'bc', 'br']"
                  :key="pos"
                  type="button"
                  :aria-pressed="
                    edit.position === pos ||
                    (idx === 1 && edit.position === 'top') ||
                    (idx === 7 && edit.position === 'bottom')
                  "
                  :title="pos"
                  @click="edit.position = pos"
                >
                  ·
                </button>
              </div>
            </div>
            <div class="grid-2">
              <label
                >字号 px（0 自动）<input v-model.number="edit.fontSize" type="number" min="0"
              /></label>
              <label>颜色<input v-model="edit.ink" type="color" aria-label="水印颜色" /></label>
            </div>
            <label class="param-line"
              >Logo 大小 {{ Math.round(edit.logoScale * 100) }}%
              <input
                v-model.number="edit.logoScale"
                type="range"
                min="0.15"
                max="0.8"
                step="0.05"
              />
            </label>
            <label class="param-line"
              >透明度 {{ Math.round(edit.opacity * 100) }}%
              <input v-model.number="edit.opacity" type="range" min="0" max="1" step="0.05" />
            </label>
            <div class="grid-2">
              <label
                >角度<input v-model.number="edit.angle" type="number" min="-180" max="180"
              /></label>
              <label>平铺间距<input v-model.number="edit.tileGap" type="number" min="0" /></label>
            </div>
            <label><input v-model="edit.tile" type="checkbox" />平铺水印</label>
            <div class="bar">
              <button type="button" class="primary" :disabled="!batch.length" @click="applyToBatch">
                应用到 {{ batch.length }} 张
              </button>
            </div>
          </template>

          <!-- 5 合并 -->
          <template v-if="mode === 5">
            <label class="param-line"
              >排列方式
              <select v-model="layout" aria-label="排列">
                <option value="vertical">竖排</option>
                <option value="horizontal">横排</option>
                <option value="free">自由画布（可拖动图层）</option>
              </select>
            </label>
            <div class="grid-2">
              <template v-if="layout === 'free'">
                <label
                  >画布宽（0 自动）<input
                    v-model.number="mergeCanvas.canvasW"
                    type="number"
                    min="0"
                /></label>
                <label
                  >画布高（0 自动）<input
                    v-model.number="mergeCanvas.canvasH"
                    type="number"
                    min="0"
                /></label>
              </template>
              <label
                >排列间距<input v-model.number="mergeCanvas.gap" type="number" min="0" max="2000" />
                px</label
              >
            </div>
            <label><input v-model="mergeCanvas.transparent" type="checkbox" />透明画布背景</label>
            <input
              v-if="!mergeCanvas.transparent"
              v-model="mergeCanvas.bg"
              type="color"
              aria-label="合并画布背景"
            />
            <template v-if="layout === 'free' && current">
              <div class="grid-2">
                <label v-for="(label, k) in { x: 'X', y: 'Y', zoom: '缩放 %' }" :key="k">
                  {{ label }}
                  <input
                    type="number"
                    :value="current[k] ?? (k === 'zoom' ? 100 : 0)"
                    @change="position(k, $event)"
                  />
                </label>
              </div>
              <div class="bar">
                <button type="button" @click="moveLayer(-1)">上移层级</button>
                <button type="button" @click="moveLayer(1)">下移层级</button>
              </div>
              <small class="hint"
                >在预览画布上直接按住当前选中素材拖动，可放在负坐标区域；用缩略图切换选中素材</small
              >
            </template>
            <div class="bar">
              <select v-model="format" aria-label="格式">
                <option value="webp">WebP</option>
                <option value="png">PNG</option>
                <option value="jpeg">JPEG</option>
              </select>
              <label v-if="format !== 'png'"
                >质量 {{ quality
                }}<input v-model.number="quality" type="range" min=".1" max="1" step=".05"
              /></label>
            </div>
          </template>

          <!-- 6 取色 -->
          <template v-if="mode === 6">
            <small class="hint">点击左侧预览图任意位置精确取色；下方同时列出主色与占比</small>
            <div v-if="pickedColor" class="picked-box tool-card">
              <div class="picked-swatch" :style="{ background: pickedColor }" />
              <input v-model="pickedColor" class="mono" aria-label="吸取的颜色" />
              <div class="bar">
                <select v-model="pickedFormat" aria-label="取色格式">
                  <option value="hex">HEX</option>
                  <option value="rgb">RGB</option>
                  <option value="hsl">HSL</option>
                </select>
                <button type="button" class="primary" @click="copyText(selectedColorValue())">
                  复制 {{ selectedColorValue() }}
                </button>
              </div>
            </div>
            <small class="hint">主色占比</small>
            <div class="palette-list">
              <button
                v-for="s in swatches"
                :key="s.color"
                type="button"
                class="swatch-row"
                title="点击复制 HEX"
                @click="copyText(s.color)"
              >
                <span class="swatch-chip" :style="{ background: s.color }" />
                <span class="mono">{{ s.color }}</span>
                <small class="hint">{{ s.percentage }}%</small>
              </button>
            </div>
          </template>

          <!-- 7 压缩 -->
          <template v-if="mode === 7">
            <label><input v-model="keepFormat" type="checkbox" />保持原格式（PNG/JPEG/WebP）</label>
            <label v-if="!keepFormat" class="param-line"
              >压缩格式
              <select v-model="format" aria-label="压缩格式">
                <option value="webp">WebP（体积最小）</option>
                <option value="jpeg">JPEG</option>
                <option value="png">PNG 无损</option>
              </select>
            </label>
            <label v-if="keepFormat || format !== 'png'" class="param-line"
              >质量 {{ quality }}
              <input v-model.number="quality" type="range" min=".1" max="1" step=".05" />
            </label>
            <small class="hint"
              >参数实时作用于预览与导出，无需额外点「应用」。PNG 无损重编码不一定减小体积，建议转
              WebP 或 JPEG。</small
            >
          </template>

          <!-- 8 格式转换 -->
          <template v-if="mode === 8">
            <label class="param-line"
              >目标格式
              <select v-model="format" aria-label="目标格式">
                <option value="webp">WebP</option>
                <option value="png">PNG</option>
                <option value="jpeg">JPEG</option>
                <option value="ico">ICO 图标（PNG 内嵌）</option>
                <option value="svg">SVG（内嵌高清位图）</option>
              </select>
            </label>
            <label v-if="format === 'webp' || format === 'jpeg'" class="param-line"
              >质量 {{ quality }}
              <input v-model.number="quality" type="range" min=".1" max="1" step=".05" />
            </label>
            <small class="hint"
              >支持 PNG、JPEG、WebP、GIF 首帧、AVIF、BMP 与安全清理后的
              SVG、HEIC/TIFF（视浏览器解码支持）</small
            >
          </template>

          <!-- 9 转 PDF -->
          <template v-if="mode === 9">
            <div class="grid-2">
              <label
                >纸张
                <select v-model="pdfOpts.paper" aria-label="PDF 纸张">
                  <option value="auto">按原图自适应</option>
                  <option value="a4">A4</option>
                  <option value="a5">A5</option>
                  <option value="a3">A3</option>
                  <option value="letter">Letter</option>
                </select>
              </label>
              <label
                >方向
                <select v-model="pdfOpts.orientation" aria-label="PDF 方向">
                  <option value="auto">按原图横竖</option>
                  <option value="portrait">竖向</option>
                  <option value="landscape">横向</option>
                </select>
              </label>
              <label
                >适配方式
                <select v-model="pdfOpts.fit" aria-label="PDF 适配方式">
                  <option value="contain">适应留白</option>
                  <option value="cover">填充铺满</option>
                  <option value="original">原始大小</option>
                </select>
              </label>
              <label
                >边距 mm<input v-model.number="pdfOpts.marginMm" type="number" min="0" max="150"
              /></label>
            </div>
            <label class="param-line"
              >JPEG 内嵌质量 {{ pdfOpts.quality }}
              <input v-model.number="pdfOpts.quality" type="range" min="0.5" max="1" step="0.05" />
            </label>
            <small class="hint"
              >照片按可调质量 JPEG 内嵌，文件体积远小于 PNG 内嵌；页边距单位为 mm。</small
            >
            <button type="button" :disabled="!batch.length" @click="save(true)">
              生成并交给 PDF 工具
            </button>
          </template>

          <!-- 10/11 GIF -->
          <template v-if="mode >= 10">
            <template v-if="mode === 11">
              <div class="grid-2">
                <label
                  >开始秒<input v-model.number="gif.start" type="number" min="0" step="0.1"
                /></label>
                <label
                  >结束秒<input v-model.number="gif.end" type="number" min="0" step="0.1"
                /></label>
              </div>
              <label class="range-line"
                >开始
                <input
                  v-model.number="gif.start"
                  type="range"
                  min="0"
                  :max="videoDuration || 30"
                  step="0.1"
                  @input="keepGifRange"
                />
              </label>
              <label class="range-line"
                >结束
                <input
                  v-model.number="gif.end"
                  type="range"
                  :min="0"
                  :max="videoDuration || 30"
                  step="0.1"
                />
              </label>
              <small class="hint"
                >视频总长 {{ videoDuration.toFixed(1) }}s，选取片段最多导出 180 帧</small
              >
            </template>
            <div class="grid-2">
              <label
                >长边 px<input v-model.number="gif.side" type="number" min="16" max="720"
              /></label>
              <label>帧率<input v-model.number="gif.fps" type="number" min="1" max="30" /></label>
            </div>
            <label class="param-line"
              >循环次数
              <input v-model.number="gif.loopCount" type="number" min="0" max="100" />
              <small class="hint">0 为无限循环，1 为播放一次</small>
            </label>
            <div class="param-line">
              背景<input v-model="gif.bg" type="color" aria-label="GIF 背景" />
            </div>
            <div class="bar">
              <button type="button" :disabled="busy" @click="previewGif">生成动图预览</button>
            </div>
          </template>
        </fieldset>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.img-workspace {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 260px;
}
.img-main {
  flex: 1;
}
.unloaded,
.unloaded .img-preview-col,
.unloaded .stage {
  min-height: 156px;
}
.img-main.empty .stage {
  background: none;
}
.img-main.empty .img-preview-col {
  border: 0;
  padding: 0;
  background: none;
}
.strip {
  order: 1;
}
.stage :is(.painting, .crop-stage, .original) {
  transform: var(--pan) scale(var(--zoom));
}
.stage.panning {
  cursor: grabbing;
}
.stage.compare :is(.painting, .crop-stage) {
  visibility: hidden;
}
.original {
  position: absolute;
  max-height: 100%;
}
.stage.actual .painting :deep(canvas),
.stage.actual .original {
  max-width: none;
  max-height: none;
}
.stage.actual .crop-box-wrap {
  width: auto !important;
  max-width: none;
  max-height: none;
}
.stage.actual canvas.orig-canvas {
  width: auto;
  max-width: none;
}
.img-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  gap: 10px;
}
.img-preview-col {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 260px;
  min-width: 0;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  background: var(--meowv-os-tile);
}
.strip {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  flex: none;
  padding-bottom: 2px;
}
.thumb-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
  width: 138px;
  padding: 4px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-control-compact);
  background: var(--field);
}
.thumb-card.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.thumb-check {
  position: absolute;
  top: 3px;
  left: 3px;
  z-index: 1;
}
.thumb-open {
  flex: 1;
  flex-direction: column !important;
  gap: 3px !important;
  padding: 2px !important;
  background: transparent !important;
  min-width: 0;
}
.thumb-img {
  width: 100%;
  height: 38px;
  object-fit: cover;
  border-radius: 4px;
  background: #8882;
}
.thumb-open small {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-micro-size);
}
.thumb-del {
  position: absolute;
  right: 2px;
  bottom: 2px;
  padding: 0 4px !important;
  font-size: var(--text-caption-size);
  opacity: 0.65;
}
.stage {
  position: relative;
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 180px;
  overflow: hidden;
  border-radius: var(--radius-control);
  background: repeating-conic-gradient(#8882 0 25%, transparent 0 50%) 0/18px 18px;
}
.painting {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  grid-template-rows: minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
}
.painting.grab {
  cursor: grab;
  touch-action: none;
}
.painting.crosshair {
  cursor: crosshair;
}
.painting :deep(canvas) {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.crop-stage {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  min-height: 180px;
}
.crop-box-wrap {
  position: relative;
  display: inline-block;
  max-width: 100%;
  max-height: 100%;
  line-height: 0;
}
.crop-box-wrap canvas {
  width: 100%;
  height: auto;
  display: block;
}
.crop-overlay {
  position: absolute;
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.52);
  border: 2px solid var(--accent);
  cursor: move;
  touch-action: none;
  box-sizing: border-box;
}
.crop-handle {
  position: absolute;
  width: 12px;
  height: 12px;
  background: #fff;
  border: 2px solid var(--accent);
  border-radius: 2px;
}
.crop-handle.nw {
  top: -7px;
  left: -7px;
  cursor: nwse-resize;
}
.crop-handle.ne {
  top: -7px;
  right: -7px;
  cursor: nesw-resize;
}
.crop-handle.sw {
  bottom: -7px;
  left: -7px;
  cursor: nesw-resize;
}
.crop-handle.se {
  bottom: -7px;
  right: -7px;
  cursor: nwse-resize;
}
.gif-preview-overlay {
  display: grid;
  place-items: center;
  max-width: 45%;
  max-height: 100%;
  padding: 4px;
  border-radius: var(--radius-control-compact);
  background: #ffffffcc;
  box-shadow: 0 2px 12px #0002;
}
.gif-preview-overlay img {
  max-height: 42vh;
}
video {
  max-height: 48vh;
}
.params-card {
  align-self: stretch;
  overflow: auto;
  max-height: 100%;
}
.param-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
}
.param-line input[type='number'] {
  width: 84px;
}
.param-line input[type='range'] {
  flex: 1;
  background: transparent;
}
.full-input {
  width: 100%;
}
.grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.grid-2 label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  font-size: var(--text-caption-size);
}
.grid-2 input[type='number'] {
  width: 64px;
}
.mini-chip {
  padding: 3px 7px !important;
  font-size: var(--text-micro-size);
}
.picked-box {
  gap: 8px;
}
.picked-swatch {
  height: 40px;
  border-radius: 6px;
  border: 1px solid var(--meowv-os-divider);
}
.palette-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.swatch-row {
  justify-content: flex-start !important;
  padding: 4px 8px !important;
  border: 1px solid var(--meowv-os-divider);
}
.swatch-chip {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  border: 1px solid #0002;
}
.swatch-row small {
  margin-left: auto;
}
.img-params {
  display: flex;
  min-height: 0;
  overflow: auto;
}
.params-card {
  flex: 1;
  min-height: 0;
}
@container (min-width:760px) {
  .img-main:not(.empty) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 280px;
  }
  .img-op-nav .inspector-toggle {
    display: none;
  }
}
@container (max-width:759px) {
  .img-params {
    display: none;
  }
  .img-params.expanded {
    display: flex;
    position: absolute;
    inset: 0 0 0 auto;
    z-index: 3;
    width: min(100%, 300px);
    background: var(--surface);
    box-shadow: var(--panel-shadow);
    border-radius: var(--radius-card);
  }
}
</style>
