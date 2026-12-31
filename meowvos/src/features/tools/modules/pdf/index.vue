<script setup lang="ts">
import { actionLabel, actionId } from '../../session/actionIds';
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { PDFDocument } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { move } from '../../shared/move';
import {
  annotate,
  buildPdf,
  formatPattern,
  range,
  parsePageGroups,
  parityPositions,
  type Page,
  type PdfMetaInput,
} from './pages';
import { looksEncrypted, PdfPasswordError, reader, render, renderBase } from './render';
import Thumb from './Thumb.vue';
import { historyOf } from '../../session/history';
import { download, encode, saveFiles } from '../../shared/files';
import FileDrop from '../../components/FileDrop.vue';
import ImportFiles from '../../components/ImportFiles.vue';
import { inject } from 'vue';
import ToolOverflowBar, { type ToolBarOption } from '../../components/ToolOverflowBar.vue';
import type { UiIconName } from '@/shared/icons';
import {
  useFileCommands,
  useToolCommands,
  useSelectedAction,
  confirmationKey,
  type Action,
} from '../../session/commands';
import MarkImage from '../../components/MarkImage.vue';
import { pdfActions } from './actions';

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
const emit = defineEmits<{ dirty: [boolean]; received: [boolean] }>();

const {
  state: pages,
  commit,
  past,
  future,
  undo,
  redo,
} = historyOf<Page[]>([], (v) => emit('dirty', v));

const release: (() => Promise<void>)[] = [];
const docs: (PDFDocument | undefined)[] = [],
  readers: (PDFDocumentProxy | undefined)[] = [],
  names: string[] = [],
  sizes: number[] = [],
  versions: string[] = [];

const inspector = ref(false);
const selected = ref<number[]>([]),
  expanded = ref(0),
  status = ref(''),
  busy = ref(false),
  selection = ref(''),
  delRange = ref(''),
  mode = ref<string>(pdfActions[1]),
  sourceFilter = ref(-1),
  insert = ref(false),
  fileViewOverride = ref<'auto' | 'files' | 'pages'>('auto');

// 水印配置
const mark = ref(''),
  logo = ref<HTMLCanvasElement>(),
  markSize = ref(42),
  markColor = ref('#3c465f'),
  markOpacity = ref(0.34),
  wmAngle = ref(-30),
  wmPos = ref('center'),
  logoScale = ref(100),
  wmRange = ref('');

// 页码配置
const position = ref('bc'),
  pattern = ref('{n}'),
  start = ref(1),
  skip = ref(false),
  numSize = ref(12),
  numRange = ref('');

// 拆分、提取、转图片配置
const group = ref(1),
  splitKind = ref<'count' | 'page' | 'groups' | 'ranges'>('count'),
  groupsText = ref('1-3;4-8'),
  rangesText = ref('1-3,5,8-10'),
  each = ref(false),
  renumber = ref(false),
  side = ref(1600),
  scaleMode = ref<'side' | 'zoom'>('zoom'),
  zoom = ref(1.5),
  quality = ref(0.92),
  format = ref('png'),
  imgScope = ref<'all' | 'selected' | 'odd' | 'even' | 'range'>('all'),
  imgRange = ref('');

// 密码解锁队列与结果确认列表
const lockedQueue = ref<{ file: File; bytes: ArrayBuffer; wrong: boolean }[]>([]),
  passwordInput = ref(''),
  results = ref<{ name: string; blob: Blob }[]>([]),
  downloaded = new Set<string>();

interface MetaForm {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
}
const metaForms = reactive<Record<number, MetaForm>>({}),
  metaSource = ref(0);

let next = 0,
  drag = -1,
  totalBytes = 0,
  task = new AbortController();

const chosen = computed(() => pages.value.filter((p) => selected.value.includes(p.id)));
const showFiles = computed(() =>
  fileViewOverride.value === 'auto'
    ? mode.value === pdfActions[0]
    : fileViewOverride.value === 'files',
);
const presentSources = computed(() => {
  const seen = new Set<number>();
  const list: number[] = [];
  for (const p of pages.value) {
    if (!seen.has(p.source)) {
      seen.add(p.source);
      list.push(p.source);
    }
  }
  return list;
});
const largeFileWarning = computed(() => {
  if (totalBytes > 80 * 1024 ** 2) return '合并后的 PDF 体积较大，导出和处理可能需要较长时间';
  if (sizes.some((s) => s > 50 * 1024 ** 2)) return '包含超过 50 MiB 的大型 PDF，建议分批处理';
  return '';
});

watch(sourceFilter, () => {
  expanded.value = 0;
  selected.value = [];
});
watch(pages, () => {
  if (!pages.value.some((p) => p.source === sourceFilter.value)) sourceFilter.value = -1;
  selected.value = chosen.value.map((p) => p.id);
  expanded.value = 0;
});
watch(
  () => [props.shown, props.action],
  () => {
    if (props.shown && props.action && actionLabel('pdf', props.action)) {
      mode.value = actionLabel('pdf', props.action);
      inspector.value = pdfActions.findIndex((a) => a === mode.value) > 1;
      if (mode.value === pdfActions[0]) fileViewOverride.value = 'auto';
    }
  },
  { immediate: true },
);

function selectRange() {
  try {
    selected.value = range(selection.value, pages.value);
    status.value = '';
  } catch (e) {
    status.value = e instanceof Error ? e.message : String(e);
  }
}
function selectParity(parity: 'odd' | 'even') {
  const filtered =
    sourceFilter.value === -1
      ? pages.value
      : pages.value.filter((p) => p.source === sourceFilter.value);
  selected.value = parityPositions(filtered.length, parity).map((n) => filtered[n - 1]!.id);
}
function toggle(id: number) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((x) => x !== id)
    : [...selected.value, id];
}
function scopeIds(rangeText = ''): number[] {
  if (rangeText.trim()) return range(rangeText, pages.value);
  if (selected.value.length) return selected.value;
  return pages.value.map((p) => p.id);
}
function applyToScope(fn: (p: Page, i: number) => Page, rangeText = '', label: string) {
  try {
    const ids = new Set(scopeIds(rangeText));
    commit(pages.value.map((p, i) => (ids.has(p.id) ? fn(p, i) : p)));
    status.value = `已应用到 ${ids.size} 页（${label}）`;
  } catch (e) {
    status.value = e instanceof Error ? e.message : String(e);
  }
}
function changeSelection(fn: (p: Page, i: number) => Page) {
  if (!selected.value.length) return;
  const ids = new Set(selected.value);
  commit(pages.value.map((p, i) => (ids.has(p.id) ? fn(p, i) : p)));
}
function duplicate() {
  if (!chosen.value.length || pages.value.length + chosen.value.length > 500) return;
  const ids = new Set(selected.value);
  commit(pages.value.flatMap((p) => (ids.has(p.id) ? [p, { ...p, id: ++next }] : [p])));
}
function deleteIds(ids: number[]) {
  if (!ids.length) return;
  const set = new Set(ids);
  const remaining = pages.value.filter((p) => !set.has(p.id));
  if (!remaining.length && pages.value.length) {
    // 允许删空页面列表，用户可重新添加
  }
  commit(remaining);
  selected.value = selected.value.filter((id) => !set.has(id));
  status.value = `已删除 ${ids.length} 页，可通过「撤销」恢复`;
}
function deleteRangeInput() {
  try {
    deleteIds(range(delRange.value, pages.value));
  } catch (e) {
    status.value = e instanceof Error ? e.message : String(e);
  }
}

/* 水印与页码参数实时同步到预览（导出共用 decorate / numFor） */
const hasWatermark = (p: Page) => !!(p.mark || p.logo);
function decorate(p: Page): Page {
  let nextPage = p;
  if (hasWatermark(p) && mode.value === pdfActions[4]) {
    nextPage = {
      ...nextPage,
      markSize: markSize.value,
      markColor: markColor.value,
      markOpacity: markOpacity.value,
      wmAngle: wmAngle.value,
      wmPos: wmPos.value,
      logoScale: logoScale.value,
    };
  }
  if (nextPage.numbered && mode.value === pdfActions[5]) {
    nextPage = {
      ...nextPage,
      pattern: formatPattern(pattern.value),
      position: position.value,
      numSize: numSize.value,
    };
  }
  return nextPage;
}
function numberedPagesIn(list: Page[]) {
  return list.filter((p) => decorate(p).numbered);
}
const fullNumberedCount = computed(() => numberedPagesIn(pages.value).length || 1);
function numFor(p: Page, list = pages.value): number {
  const base = Number.isInteger(start.value) ? start.value : 1;
  const numberedIds = list.filter((x) => decorate(x).numbered).map((x) => x.id);
  const idx = numberedIds.indexOf(p.id);
  if (idx >= 0) return base + idx;
  return (
    base +
    Math.max(
      0,
      list.findIndex((x) => x.id === p.id),
    )
  );
}
function previewPage(p: Page) {
  let d = decorate(p);
  if (mode.value === pdfActions[5] && skip.value && pages.value[0]?.id === p.id) {
    d = { ...d, numbered: false };
  }
  return d;
}

const patternMissingN = computed(
  () => pattern.value.trim().length > 0 && !/\{(?:n|02|03)\}/.test(pattern.value),
);

const numPresets = [
  { label: '1', value: '{n}' },
  { label: '01', value: '{02}' },
  { label: '001', value: '{03}' },
  { label: '第 1 页', value: '第 {n} 页' },
  { label: '1 / 10', value: '{n} / {total}' },
  { label: '第 1 页，共 10 页', value: '第 {n} 页，共 {total} 页' },
];
const wmPositions = [
  { label: '左上', value: 'tl' },
  { label: '上中', value: 'tc' },
  { label: '右上', value: 'tr' },
  { label: '左中', value: 'ml' },
  { label: '居中', value: 'center' },
  { label: '右中', value: 'mr' },
  { label: '左下', value: 'bl' },
  { label: '下中', value: 'bc' },
  { label: '右下', value: 'br' },
];

function applyWatermark() {
  const empty = !mark.value.trim() && !logo.value;
  applyToScope(
    (p) => ({
      ...p,
      mark: mark.value.trim() || undefined,
      logo: logo.value,
      markSize: markSize.value,
      markColor: markColor.value,
      markOpacity: markOpacity.value,
      wmAngle: wmAngle.value,
      wmPos: wmPos.value,
      logoScale: logoScale.value,
    }),
    wmRange.value,
    empty ? '清除水印' : '添加/更新水印',
  );
}
function removeWatermark() {
  try {
    const ids = new Set(scopeIds(wmRange.value));
    commit(
      pages.value.map((p) => (ids.has(p.id) ? { ...p, mark: undefined, logo: undefined } : p)),
    );
    status.value = `已移除 ${ids.size} 页的水印`;
  } catch (e) {
    status.value = e instanceof Error ? e.message : String(e);
  }
}
function applyPageNumbers() {
  try {
    const ids = new Set(scopeIds(numRange.value));
    commit(
      pages.value.map((p, i) =>
        ids.has(p.id) && !(skip.value && i === 0)
          ? {
              ...p,
              numbered: true,
              position: position.value,
              pattern: formatPattern(pattern.value),
              numSize: numSize.value,
            }
          : p,
      ),
    );
    status.value = `已为 ${ids.size} 页添加/更新页码`;
  } catch (e) {
    status.value = e instanceof Error ? e.message : String(e);
  }
}
function removePageNumbers() {
  try {
    const ids = new Set(scopeIds(numRange.value));
    commit(pages.value.map((p) => (ids.has(p.id) ? { ...p, numbered: false } : p)));
    status.value = `已移除 ${ids.size} 页页码`;
  } catch (e) {
    status.value = e instanceof Error ? e.message : String(e);
  }
}

async function run(work: (signal: AbortSignal) => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  task = new AbortController();
  try {
    await work(task.signal);
  } catch (e) {
    status.value = task.signal.aborted ? '已取消' : e instanceof Error ? e.message : String(e);
  } finally {
    busy.value = false;
  }
}

async function loadOne(file: File, bytes: ArrayBuffer, password?: string): Promise<string | null> {
  let pdfDoc: PDFDocument | undefined;
  let proxy: { doc: PDFDocumentProxy; destroy: () => Promise<void> } | undefined;
  try {
    try {
      pdfDoc = await PDFDocument.load(bytes.slice(0), {
        ignoreEncryption: true,
        updateMetadata: false,
      });
    } catch {
      pdfDoc = undefined;
    }
    proxy = await reader(bytes.slice(0), password);
    if (!proxy.doc.numPages || proxy.doc.numPages > 500) throw Error('请限制在 1–500 页');
    const count = pdfDoc ? pdfDoc.getPageCount() : proxy.doc.numPages;
    if (count + pages.value.length > 500) throw Error('总页数超过 500 页上限');
    const source = docs.length;
    docs.push(pdfDoc);
    readers.push(proxy.doc);
    release.push(proxy.destroy);
    names.push(file.name);
    sizes.push(file.size);
    versions.push(
      new TextDecoder('latin1').decode(bytes.slice(0, 16)).match(/%PDF-([\d.]+)/)?.[1] ?? '未知',
    );
    totalBytes += file.size;
    const newPages: Page[] = Array.from({ length: count }, (_, index) => ({
      index,
      source,
      id: ++next,
      angle: 0,
    }));
    let offset =
      insert.value && chosen.value.length
        ? pages.value.indexOf(chosen.value.at(-1)!) + 1
        : pages.value.length;
    if (offset < 0 || offset > pages.value.length) offset = pages.value.length;
    const list = [...pages.value];
    list.splice(offset, 0, ...newPages);
    commit(list);
    if (!pdfDoc) return `（${file.name} 已用密码解锁预览，导出 PDF 时将按高清页面重绘）`;
    return null;
  } catch (e) {
    if (proxy) await proxy.destroy();
    if (e instanceof PdfPasswordError) throw e;
    if (looksEncrypted(bytes)) throw new PdfPasswordError(false);
    return file.name + ' · ' + (e instanceof Error ? e.message : '损坏或超出页数限制');
  }
}

function add(files: File[]) {
  if (!files.length || busy.value) return Promise.resolve();
  return run(async (signal) => {
    const failed: string[] = [];
    for (const file of files) {
      signal.throwIfAborted();
      if (file.size > 128 * 1024 ** 2 || totalBytes + file.size > 256 * 1024 ** 2) {
        failed.push(file.name + '（大小超过限制）');
        continue;
      }
      const bytes = await file.arrayBuffer();
      try {
        const note = await loadOne(file, bytes);
        if (note) failed.push(note);
      } catch (e) {
        if (e instanceof PdfPasswordError) {
          lockedQueue.value.push({ file, bytes, wrong: false });
        } else {
          failed.push(file.name + ' · ' + (e instanceof Error ? e.message : String(e)));
        }
      }
    }
    if (pages.value.length) track(mode.value);
    if (failed.length) status.value = failed.join('；');
  });
}

const activeLocked = computed(() => lockedQueue.value[0]);
async function unlockCurrent() {
  const item = activeLocked.value;
  if (!item || !passwordInput.value) return;
  const pw = passwordInput.value;
  passwordInput.value = '';
  await run(async () => {
    try {
      const note = await loadOne(item.file, item.bytes, pw);
      lockedQueue.value.shift();
      if (note) status.value = note;
      else if (!lockedQueue.value.length) status.value = '密码正确，文件已解锁添加';
    } catch (e) {
      if (e instanceof PdfPasswordError) {
        lockedQueue.value = [{ ...item, wrong: true }, ...lockedQueue.value.slice(1)];
      }
      throw e;
    }
  });
}
function skipLocked() {
  lockedQueue.value.shift();
  passwordInput.value = '';
}

watch(
  () => props.incoming,
  async (file) => {
    if (file) {
      const before = pages.value.length;
      await add([file]);
      emit(
        'received',
        pages.value.length > before || lockedQueue.value.some((x) => x.file === file),
      );
    }
  },
  { immediate: true },
);

/* 拆分分组计算 */
const splitGroupsPreview = computed(() => {
  const n = pages.value.length;
  if (!n) return { count: 0, error: '' };
  try {
    if (splitKind.value === 'page') return { count: n, error: '' };
    if (splitKind.value === 'count') {
      const size = Math.floor(Number(group.value));
      return {
        count: size >= 1 ? Math.ceil(n / size) : 0,
        error: size >= 1 ? '' : '每份页数需 ≥ 1',
      };
    }
    if (splitKind.value === 'groups') {
      return { count: parsePageGroups(groupsText.value, n, true).length, error: '' };
    }
    return { count: parsePageGroups(rangesText.value, n, false).length, error: '' };
  } catch (e) {
    return { count: 0, error: e instanceof Error ? e.message : String(e) };
  }
});

const imageTargets = computed(() => {
  if (!pages.value.length) return [];
  switch (imgScope.value) {
    case 'selected':
      return chosen.value.length ? pages.value.filter((p) => selected.value.includes(p.id)) : [];
    case 'odd':
      return pages.value.filter((_, i) => i % 2 === 0);
    case 'even':
      return pages.value.filter((_, i) => i % 2 === 1);
    case 'range':
      try {
        const ids = new Set(range(imgRange.value, pages.value));
        return pages.value.filter((p) => ids.has(p.id));
      } catch {
        return [];
      }
    default:
      return pages.value;
  }
});

function metaFor(src: number): MetaForm {
  if (!metaForms[src]) {
    const doc = docs[src];
    metaForms[src] = {
      title: doc?.getTitle() ?? '',
      author: doc?.getAuthor() ?? '',
      subject: doc?.getSubject() ?? '',
      keywords: doc?.getKeywords() ?? '',
      creator: doc?.getCreator() ?? '',
    };
  }
  return metaForms[src]!;
}
watch(
  [mode, metaSource, presentSources],
  () => {
    if (mode.value === pdfActions[9]) {
      if (!presentSources.value.includes(metaSource.value))
        metaSource.value = presentSources.value[0] ?? 0;
      metaFor(metaSource.value);
    }
  },
  { immediate: true },
);

const metaReadonly = computed(() => {
  const src = metaSource.value;
  const doc = docs[src];
  const filePages = pages.value.filter((p) => p.source === src);
  let pageSizeText = '—';
  if (doc && filePages.length) {
    const page = doc.getPage(filePages[0]!.index);
    const { width, height } = page.getSize();
    pageSizeText = `${Math.round((width * 25.4) / 72)} × ${Math.round((height * 25.4) / 72)} mm`;
  } else if (filePages.length) {
    pageSizeText = `共 ${filePages.length} 页（加密重绘源）`;
  }
  return {
    name: names[src] ?? '—',
    size: sizes[src] ? (sizes[src]! / 1024).toFixed(1) + ' KB' : '—',
    pages: String(doc?.getPageCount() ?? filePages.length),
    version: versions[src] ?? '未知',
    pageSize: pageSizeText,
    producer: doc?.getProducer() || '未记录',
  };
});

function clearMetaFields(src: number) {
  metaForms[src] = { title: '', author: '', subject: '', keywords: '', creator: '' };
}
function resetMetaFields(src: number) {
  delete metaForms[src];
  metaFor(src);
}
const metaFormCurrent = computed(() => metaFor(metaSource.value));

function renderLockedPage(p: Page, list: Page[]) {
  return async () => {
    const proxy = readers[p.source];
    if (!proxy) throw Error('缺少加密文件的预览渲染器');
    const clean: Page = { ...p, mark: undefined, logo: undefined, numbered: false };
    const { ctx, ptScale } = await renderBase(proxy, clean, 1800, 0);
    const total = Math.max(1, list.filter((x) => decorate(x).numbered).length);
    annotate(ctx, decorate(p), numFor(p, list), ptScale, total);
    return ctx.canvas;
  };
}

async function save(kind: 'all' | 'partial' | 'split' | 'images' | 'metadata') {
  if (kind !== 'images' && !(await confirmTool(warning))) return;
  track(mode.value);
  void run(async (signal) => {
    const files: { blob: Blob; name: string }[] = [];
    const displayList = pages.value.map(previewPage);
    if (kind === 'images') {
      const targets = imageTargets.value;
      if (!targets.length) throw Error('没有符合筛选条件的页面');
      const used = new Set<string>();
      for (const [i, p] of targets.entries()) {
        signal.throwIfAborted();
        status.value = `渲染图片 ${i + 1} / ${targets.length}`;
        const decorated = previewPage(p);
        const proxy = readers[p.source];
        if (!proxy) throw Error('缺少页面渲染器');
        const canvasOut = await render(
          proxy,
          decorated,
          numFor(p, displayList),
          side.value,
          fullNumberedCount.value,
          scaleMode.value === 'zoom' ? zoom.value : 0,
        );
        const blob = await encode(
          canvasOut,
          'image/' + format.value,
          format.value === 'png' ? undefined : quality.value,
        );
        let name = `page-${p.index + 1}.${format.value}`;
        let suffix = 2;
        while (used.has(name)) name = `page-${p.index + 1}-${suffix++}.${format.value}`;
        used.add(name);
        files.push({ blob, name });
      }
    } else {
      let chunks: Page[][] = [];
      if (kind === 'split') {
        const n = pages.value.length;
        let positionGroups: number[][];
        if (splitKind.value === 'page')
          positionGroups = Array.from({ length: n }, (_, i) => [i + 1]);
        else if (splitKind.value === 'count') {
          const size = Math.floor(Number(group.value));
          if (!(size >= 1)) throw Error('请输入有效的每份页数');
          positionGroups = [];
          for (let startPos = 1; startPos <= n; startPos += size) {
            positionGroups.push(
              Array.from({ length: Math.min(size, n - startPos + 1) }, (_, k) => startPos + k),
            );
          }
        } else if (splitKind.value === 'groups')
          positionGroups = parsePageGroups(groupsText.value, n, true);
        else positionGroups = parsePageGroups(rangesText.value, n, false);
        chunks = positionGroups.map((groupPos) => groupPos.map((pos) => displayList[pos - 1]!));
      } else if (kind === 'partial') {
        const subset = chosen.value.length
          ? displayList.filter((p) => selected.value.includes(p.id))
          : [];
        if (!subset.length) throw Error('请先选择要提取的页面');
        if (each.value) chunks = subset.map((p) => [p]);
        else chunks = [subset];
      } else {
        chunks = [displayList];
      }
      const numberedForChunk = (chunk: Page[]) => {
        const map = new Map(chunk.map((p, i) => [p.id, i]));
        return (p: Page) =>
          kind === 'partial' && renumber.value
            ? (Number.isInteger(start.value) ? start.value : 1) + (map.get(p.id) ?? 0)
            : numFor(p, pages.value);
      };
      for (const [i, chunk] of chunks.entries()) {
        signal.throwIfAborted();
        status.value = `正在处理第 ${i + 1} / ${chunks.length} 份`;
        const meta =
          kind === 'metadata'
            ? (metaForms[metaSource.value] as PdfMetaInput | undefined)
            : undefined;
        const lockedRenderers = new Map<number, () => Promise<HTMLCanvasElement>>();
        const blob = await buildPdf(chunk, docs, numberedForChunk(chunk), signal, {
          meta,
          renderLocked: async (p) => {
            let fn = lockedRenderers.get(p.id);
            if (!fn) {
              fn = renderLockedPage(p, pages.value);
              lockedRenderers.set(p.id, fn);
            }
            return fn();
          },
        });
        const name =
          kind === 'all'
            ? 'meowv.pdf'
            : kind === 'metadata'
              ? 'metadata-' + (names[metaSource.value]?.replace(/\.pdf$/i, '') || 'export') + '.pdf'
              : `pages-${i + 1}.pdf`;
        files.push({ blob, name });
      }
    }
    signal.throwIfAborted();
    results.value = files;
    downloaded.clear();
    status.value = `已生成 ${files.length} 个文件（合计 ${(files.reduce((s, f) => s + f.blob.size, 0) / 1024).toFixed(0)} KB），在下方确认后下载`;
  });
}

async function downloadOne(item: { name: string; blob: Blob }) {
  download(item.blob, item.name);
  downloaded.add(item.name);
  if (downloaded.size >= results.value.length) emit('dirty', false);
}
async function downloadZip() {
  await saveFiles(results.value, 'pdf-export');
  emit('dirty', false);
}

function moveSourceOrder(source: number, delta: number) {
  const order = presentSources.value;
  const from = order.indexOf(source),
    to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return;
  const nextOrder = [...order];
  nextOrder.splice(from, 1);
  nextOrder.splice(to, 0, source);
  commit(nextOrder.flatMap((src) => pages.value.filter((p) => p.source === src)));
}

function restoreOriginalOrder() {
  commit(
    [...pages.value].sort((a, b) =>
      a.source !== b.source ? a.source - b.source : a.index - b.index,
    ),
  );
  status.value = '已恢复为文件原始页序';
}

const warning = '重组页面可能丢失旧式签名、表单和书签。仅导出副本，继续吗？';
// 原先固定的主按钮保持在前，其余操作按序接上；宽度不足时从尾部收入“更多”。
const toolbarOrder = [1, 0, 6, 4, 5, 8, 2, 3, 7, 9];
const modeIcons: UiIconName[] = [
  'files',
  'pages',
  'file-minus',
  'rotate-right',
  'droplet',
  'list-numbered',
  'cut',
  'file-export',
  'image',
  'info',
];
const labels = [
  '合并',
  '页面管理',
  '删除',
  '旋转',
  '水印',
  '页码',
  '拆分',
  '提取',
  '转换',
  '文档信息',
];
const hints = [
  '选择多个 PDF 文件进行合并',
  '拖入 PDF 文件以管理页面',
  '选择需要删除页面的 PDF',
  '选择需要旋转页面的 PDF',
  '选择需要添加水印的 PDF',
  '选择需要添加页码的 PDF',
  '选择需要拆分的 PDF 文件',
  '选择需要提取页面的 PDF',
  '将 PDF 页面导出为图片',
  '查看与编辑 PDF 文档信息',
];
function selectMode(i: number) {
  inspector.value = i > 1;
  mode.value = pdfActions[i]!;
  fileViewOverride.value = 'auto';
  track(mode.value);
}
const commands = () =>
  pdfActions.map((label, i): Action => [
    actionId('pdf', label)!,
    label,
    () => selectMode(i),
    !busy.value,
  ]);
const track = useToolCommands(props, () => [
  ...commands(),
  ['add', '添加 PDF', () => picker.value?.open(), !busy.value, 'file'],
]);
const toolbarItems = computed<ToolBarOption[]>(() =>
  toolbarOrder.map((i) => {
    const label = pdfActions[i]!;
    const id = actionId('pdf', label)!;
    return {
      id,
      label: labels[i]!,
      menuLabel: label,
      icon: modeIcons[i]!,
      action: [id, label, () => selectMode(i), !busy.value],
      pressed: mode.value === label,
      title: label,
    };
  }),
);
const activeActionId = computed(() => actionId('pdf', mode.value));
useSelectedAction(props, () => mode.value);
function saveCurrent() {
  save(
    mode.value === pdfActions[6]
      ? 'split'
      : mode.value === pdfActions[7]
        ? 'partial'
        : mode.value === pdfActions[8]
          ? 'images'
          : mode.value === pdfActions[9]
            ? 'metadata'
            : 'all',
  );
}
const canExport = computed(
  () =>
    !!pages.value.length &&
    (mode.value !== pdfActions[7] || !!chosen.value.length) &&
    (mode.value !== pdfActions[8] || !!imageTargets.value.length) &&
    (mode.value !== pdfActions[6] || !splitGroupsPreview.value.error),
);
useFileCommands(props, busy, () => canExport.value, saveCurrent, { past, future, undo, redo });
onBeforeUnmount(() => {
  task.abort();
  release.forEach((dispose) => void dispose());
});
</script>

<template>
  <nav class="bar tool-toolbar" aria-label="操作">
    <ToolOverflowBar :items="toolbarItems" :active-id="activeActionId" />
    <span style="flex: 1" data-toolbar-spacer />
    <button
      v-if="pages.length"
      class="inspector-toggle"
      :aria-expanded="inspector"
      @click="inspector = !inspector"
    >
      参数与导出
    </button>
    <ImportFiles
      ref="picker"
      label="添加 PDF"
      accept=".pdf,application/pdf"
      multiple
      :disabled="busy"
      :primary="false"
      @files="add"
    />
    <button v-if="busy" @click="task.abort()">取消</button>
  </nav>
  <div v-if="lockedQueue.length" class="tool-card password-card">
    <form class="bar" @submit.prevent="unlockCurrent">
      <strong>🔒 {{ activeLocked?.file.name }}</strong>
      <input
        v-model="passwordInput"
        type="password"
        autocomplete="off"
        placeholder="输入 PDF 密码"
        aria-label="PDF 密码"
      />
      <button type="submit" class="primary" :disabled="!passwordInput || busy">解锁</button>
      <button type="button" @click="skipLocked">跳过此文件</button>
      <small v-if="activeLocked?.wrong" role="alert">{{
        activeLocked.wrong ? '密码错误，请重试' : ''
      }}</small>
    </form>
    <small class="hint">密码仅保存在当前会话内存中用于本次解锁，不写入草稿或存储。</small>
  </div>

  <small v-if="!pages.length && status" role="status">{{ status }}</small>
  <small v-if="pages.length && mode !== pdfActions[8]" class="hint"
    >重组页面可能丢失旧式签名、表单和书签。原文件保持不变。</small
  >
  <div v-if="pages.length" class="pdf-workspace">
    <div class="pdf-main-col">
      <!-- 上下文工具栏：未选页与已选页清晰分离 -->
      <div class="tool-card context-card">
        <div class="bar">
          <button
            type="button"
            @click="
              selected = selected.length
                ? []
                : pages
                    .filter((p) => sourceFilter === -1 || p.source === sourceFilter)
                    .map((p) => p.id)
            "
          >
            {{ selected.length ? '取消选择' : '全选' }}
          </button>
          <input
            v-model="selection"
            class="range-input mono"
            placeholder="页码如 1,3-5 或 odd"
            aria-label="选择页码范围"
            @keydown.enter="selectRange"
          />
          <button type="button" @click="selectRange">选页</button>
          <button type="button" @click="selectParity('odd')">奇数页</button>
          <button type="button" @click="selectParity('even')">偶数页</button>
          <select v-model="sourceFilter" aria-label="来源">
            <option :value="-1">所有来源</option>
            <option v-for="(name, i) in names" :key="i" :value="i">{{ name }}</option>
          </select>
          <span style="flex: 1" />
          <div class="seg" role="group" aria-label="视图切换">
            <button type="button" :aria-pressed="!showFiles" @click="fileViewOverride = 'pages'">
              页面
            </button>
            <button type="button" :aria-pressed="showFiles" @click="fileViewOverride = 'files'">
              文件
            </button>
          </div>
        </div>

        <div v-if="chosen.length" class="bar selected-bar">
          <strong>已选 {{ chosen.length }} 页</strong
          ><button @click="selectMode(7)">提取所选</button>
          <button
            type="button"
            title="逆时针 90°"
            @click="changeSelection((p) => ({ ...p, angle: (p.angle + 270) % 360 }))"
          >
            ↺ 左转
          </button>
          <button
            type="button"
            title="顺时针 90°"
            @click="changeSelection((p) => ({ ...p, angle: (p.angle + 90) % 360 }))"
          >
            ↻ 右转
          </button>
          <button type="button" :disabled="pages.length + chosen.length > 500" @click="duplicate">
            复制页
          </button>
          <button
            type="button"
            @click="
              commit(pages.filter((p) => !selected.includes(p.id)));
              selected = [];
            "
          >
            删除所选
          </button>
          <label><input v-model="insert" type="checkbox" />新文件插入选区后</label>
          <button type="button" @click="selected = []">取消选择</button>
        </div>
        <div v-else class="hint muted-bar">
          未选中页面（点击缩略图可选页；未选页时水印、页码默认作用于全部页面）
          <label v-if="pages.length"><input v-model="insert" type="checkbox" />插入选区后</label>
        </div>
      </div>

      <small v-if="largeFileWarning" class="warn-banner">⚠ {{ largeFileWarning }}</small>

      <!-- 文件视图 -->
      <div v-if="showFiles" class="files-grid">
        <div v-for="src in presentSources" :key="src" class="tool-card file-card">
          <div class="file-card-head">
            <strong :title="names[src]">{{ names[src] }}</strong>
            <span class="hint"
              >{{ pages.filter((p) => p.source === src).length }} 页 ·
              {{ (sizes[src]! / 1024).toFixed(0) }} KB</span
            >
          </div>
          <div class="bar">
            <button
              type="button"
              :disabled="busy || presentSources.indexOf(src) === 0"
              @click="moveSourceOrder(src, -1)"
            >
              前移
            </button>
            <button
              type="button"
              :disabled="busy || presentSources.indexOf(src) === presentSources.length - 1"
              @click="moveSourceOrder(src, 1)"
            >
              后移
            </button>
            <button
              type="button"
              @click="
                sourceFilter = src;
                fileViewOverride = 'pages';
              "
            >
              查看页面
            </button>
            <button
              type="button"
              @click="
                commit(pages.filter((p) => p.source !== src));
                selected = [];
              "
            >
              移除整份
            </button>
          </div>
        </div>
      </div>

      <!-- 页面缩略图 -->
      <div
        v-else
        class="pages"
        :class="{ empty: !pages.length }"
        tabindex="0"
        @paste.stop="add(Array.from($event.clipboardData?.files ?? []))"
        @dragover.prevent.stop
        @drop.prevent.stop="add(Array.from($event.dataTransfer?.files ?? []))"
      >
        <div
          v-for="(p, i) in pages"
          v-show="
            (!expanded || expanded === p.id) && (sourceFilter === -1 || sourceFilter === p.source)
          "
          :key="p.id"
          :class="{
            expanded: expanded === p.id,
            dimmed: mode === pdfActions[7] && selected.length > 0 && !selected.includes(p.id),
          }"
          :draggable="!busy"
          @dragstart.stop="drag = i"
          @dragend="drag = -1"
          @drop.stop.prevent="
            drag >= 0
              ? commit(move(pages, drag, i))
              : add(Array.from($event.dataTransfer?.files ?? []))
          "
        >
          <button
            :aria-pressed="selected.includes(p.id)"
            :title="names[p.source]"
            @click="toggle(p.id)"
            @dblclick="expanded = expanded ? 0 : p.id"
          >
            <Thumb
              v-if="readers[p.source]"
              :page="previewPage(p)"
              :doc="readers[p.source]!"
              :num="numFor(p, pages)"
              :total="fullNumberedCount"
              :large="expanded === p.id"
            />
            <small>{{ i + 1 }} · {{ names[p.source] }} (原页 {{ p.index + 1 }})</small>
          </button>
          <div class="bar page-item-bar">
            <button
              type="button"
              :disabled="busy || !i"
              title="前移一页"
              @click="commit(move(pages, i, i - 1))"
            >
              前移
            </button>
            <button
              type="button"
              :disabled="busy || i === pages.length - 1"
              title="后移一页"
              @click="commit(move(pages, i, i + 1))"
            >
              后移
            </button>
            <button v-if="expanded" type="button" @click="expanded = 0">总览</button>
          </div>
        </div>
      </div>

      <!-- 结果确认列表 -->
      <section v-if="results.length" class="tool-card results-card">
        <div class="tool-card-head">
          <span>✓ 待下载产物（{{ results.length }} 个文件）</span>
          <div class="bar">
            <button type="button" class="primary" @click="downloadZip">打包 ZIP 下载</button>
            <button type="button" @click="results = []">关闭</button>
          </div>
        </div>
        <div class="result-list">
          <div v-for="item in results" :key="item.name" class="result-item">
            <span class="mono result-name" :title="item.name">{{ item.name }}</span>
            <small class="hint">{{ Math.max(1, Math.round(item.blob.size / 1024)) }} KB</small>
            <button type="button" @click="downloadOne(item)">下载</button>
          </div>
        </div>
      </section>
    </div>

    <!-- 按模式渲染专属参数卡 -->
    <aside class="pdf-params" :class="{ expanded: inspector }">
      <section class="tool-card params-card">
        <div class="tool-card-head">
          <span>{{ mode }}</span>
          <button
            type="button"
            class="primary export-inline"
            :disabled="busy || !canExport"
            @click="saveCurrent"
          >
            {{
              mode === pdfActions[6]
                ? `导出 ${splitGroupsPreview.count} 份`
                : mode === pdfActions[7]
                  ? '导出选区 PDF'
                  : mode === pdfActions[8]
                    ? `导出 ${imageTargets.length} 张图`
                    : '导出 PDF'
            }}
          </button>
        </div>

        <!-- 合并 -->
        <template v-if="mode === pdfActions[0]">
          <p class="hint">
            已载入 {{ presentSources.length }} 个文件，共
            {{ pages.length }}
            页。在「文件」视图整体前移/后移文件，或切到「页面」视图拖动单页调整顺序。
          </p>
          <div class="bar">
            <button type="button" @click="fileViewOverride = 'files'">文件顺序视图</button>
            <button type="button" @click="fileViewOverride = 'pages'">单页排序视图</button>
          </div>
        </template>

        <!-- 整理 -->
        <template v-if="mode === pdfActions[1]">
          <p class="hint">
            拖动缩略图或用「前移 / 后移」调整页面顺序；双击页面放大预览，也可复制或删除选中页。
          </p>
          <button type="button" @click="restoreOriginalOrder">恢复原始文件页序</button>
        </template>

        <!-- 删除 -->
        <template v-if="mode === pdfActions[2]">
          <label class="field-label"
            >按页码删除
            <input v-model="delRange" placeholder="如 1-3,5 或 odd" aria-label="删除页码范围" />
          </label>
          <div class="bar">
            <button type="button" :disabled="!delRange.trim()" @click="deleteRangeInput">
              删除范围页
            </button>
            <button
              type="button"
              :disabled="!chosen.length"
              @click="
                commit(pages.filter((p) => !selected.includes(p.id)));
                selected = [];
              "
            >
              删除已选 {{ chosen.length }} 页
            </button>
          </div>
          <small class="hint"
            >删除后预览会立即减少对应页面，可点击顶部「撤销」恢复；确认无误后点击「导出
            PDF」。</small
          >
        </template>

        <!-- 旋转 -->
        <template v-if="mode === pdfActions[3]">
          <p class="hint">旋转角度叠加到所选页面（不改变原 PDF 对象方向属性的其他页）。</p>
          <div class="bar">
            <button
              type="button"
              class="primary"
              @click="
                applyToScope((p) => ({ ...p, angle: (p.angle + 90) % 360 }), '', '顺时针 90°')
              "
            >
              顺时针 90°
            </button>
            <button
              type="button"
              class="primary"
              @click="
                applyToScope((p) => ({ ...p, angle: (p.angle + 180) % 360 }), '', '旋转 180°')
              "
            >
              旋转 180°
            </button>
            <button
              type="button"
              class="primary"
              @click="
                applyToScope((p) => ({ ...p, angle: (p.angle + 270) % 360 }), '', '逆时针 90°')
              "
            >
              逆时针 90°
            </button>
          </div>
          <div class="bar">
            <button
              type="button"
              @click="applyToScope((p) => ({ ...p, angle: 0 }), '', '重置为 0°')"
            >
              重置为原始方向
            </button>
          </div>
          <small class="hint"
            >未选择页面时上方按钮作用于全部 {{ pages.length }} 页；已选择时只作用于选中的
            {{ chosen.length }} 页。</small
          >
        </template>

        <!-- 水印 -->
        <template v-if="mode === pdfActions[4]">
          <MarkImage v-model="logo" />
          <label class="field-label"
            >文字水印
            <input
              aria-label="PDF 水印文字"
              v-model="mark"
              class="full-w"
              placeholder="输入文字水印（可与 Logo 同时使用）"
            />
          </label>
          <div class="field-row">
            <label
              >字号 pt<input v-model.number="markSize" type="number" min="8" max="180"
            /></label>
            <label>颜色<input v-model="markColor" type="color" aria-label="水印颜色" /></label>
          </div>
          <div class="field-row">
            <label class="grow-label"
              >透明度 {{ Math.round(markOpacity * 100) }}%
              <input v-model.number="markOpacity" type="range" min="0.05" max="1" step="0.01" />
            </label>
            <label
              >Logo %<input v-model.number="logoScale" type="number" min="20" max="200"
            /></label>
          </div>
          <div class="field-row">
            <label class="field-label grow-label"
              >旋转角度 {{ wmAngle }}°<input
                v-model.number="wmAngle"
                type="range"
                min="-180"
                max="180"
            /></label>
          </div>
          <div class="wm-pos-row">
            <small class="hint">位置</small>
            <div class="grid-9-named" role="group" aria-label="水印位置九宫格">
              <button
                v-for="pos in wmPositions"
                :key="pos.value"
                type="button"
                :aria-pressed="wmPos === pos.value"
                @click="wmPos = pos.value"
              >
                {{ pos.label }}
              </button>
            </div>
          </div>
          <label class="field-label"
            >页码范围（可选）
            <input
              v-model="wmRange"
              placeholder="如 1-3,5；留空按当前选区或全部"
              aria-label="水印页码范围"
            />
          </label>
          <div class="bar">
            <button type="button" class="primary" @click="applyWatermark">
              应用到{{
                wmRange.trim() ? '范围' : chosen.length ? `选区(${chosen.length})` : '全部页'
              }}
            </button>
            <button type="button" @click="removeWatermark">移除范围内水印</button>
          </div>
          <small class="hint"
            >样式修改会实时同步到已加水印的页面预览与导出；ASCII
            文字为矢量可检索，中文以高清文字层嵌入。</small
          >
        </template>

        <!-- 页码 -->
        <template v-if="mode === pdfActions[5]">
          <div class="preset-grid">
            <button
              v-for="p in numPresets"
              :key="p.value"
              type="button"
              :aria-pressed="pattern === p.value"
              @click="pattern = p.value"
            >
              {{ p.label }}
            </button>
          </div>
          <label class="field-label"
            >格式（支持 {n}、{02}、{03}、{total}）
            <input v-model="pattern" class="full-w mono" maxlength="60" aria-label="页码格式" />
          </label>
          <small v-if="patternMissingN" class="warn-text" role="status">
            提示：未包含 {n}，应用和导出时会自动在末尾追加页码，输入框内容不被改写。
          </small>
          <div class="field-row">
            <label>起始页码<input v-model.number="start" type="number" /></label>
            <label>字号 pt<input v-model.number="numSize" type="number" min="6" max="48" /></label>
          </div>
          <label><input v-model="skip" type="checkbox" />跳过封面首页</label>
          <label class="field-label"
            >位置（6 种）
            <select v-model="position" aria-label="页码位置">
              <option value="tl">左上</option>
              <option value="tc">顶部居中</option>
              <option value="tr">右上</option>
              <option value="bl">左下</option>
              <option value="bc">底部居中</option>
              <option value="br">右下</option>
            </select>
          </label>
          <label class="field-label"
            >页码范围（可选）
            <input
              v-model="numRange"
              placeholder="如 2-8,10；留空按当前选区或全部"
              aria-label="页码应用范围"
            />
          </label>
          <div class="bar">
            <button type="button" class="primary" @click="applyPageNumbers">添加/更新页码</button>
            <button type="button" @click="removePageNumbers">移除页码</button>
          </div>
          <small class="hint"
            >格式、位置与字号实时反映到预览；已设置页码的页面点击「导出 PDF」即可带上。</small
          >
        </template>

        <!-- 拆分 -->
        <template v-if="mode === pdfActions[6]">
          <div class="seg" role="group" aria-label="拆分方式">
            <button
              type="button"
              :aria-pressed="splitKind === 'count'"
              @click="splitKind = 'count'"
            >
              每 N 页
            </button>
            <button type="button" :aria-pressed="splitKind === 'page'" @click="splitKind = 'page'">
              每页一份
            </button>
            <button
              type="button"
              :aria-pressed="splitKind === 'groups'"
              @click="splitKind = 'groups'"
            >
              分组
            </button>
            <button
              type="button"
              :aria-pressed="splitKind === 'ranges'"
              @click="splitKind = 'ranges'"
            >
              指定范围
            </button>
          </div>
          <label v-if="splitKind === 'count'" class="field-label"
            >每份页数
            <input v-model.number="group" type="number" min="1" />
          </label>
          <label v-if="splitKind === 'groups'" class="field-label"
            >分组（用 ; 分隔每一组）
            <input v-model="groupsText" class="full-w mono" placeholder="1-3;4-8;9-12" />
          </label>
          <label v-if="splitKind === 'ranges'" class="field-label"
            >指定范围（逗号分隔，每段导出一份 PDF）
            <input v-model="rangesText" class="full-w mono" placeholder="1-3,5,8-10" />
          </label>
          <small v-if="splitGroupsPreview.error" role="alert">{{ splitGroupsPreview.error }}</small>
          <small v-else class="hint">将拆分为 {{ splitGroupsPreview.count }} 个 PDF 文件</small>
          <button
            type="button"
            class="primary"
            :disabled="!!splitGroupsPreview.error || !splitGroupsPreview.count"
            @click="save('split')"
          >
            生成拆分文件
          </button>
        </template>

        <!-- 提取 -->
        <template v-if="mode === pdfActions[7]">
          <p class="hint">
            {{
              chosen.length
                ? `当前已选 ${chosen.length} 页，非选页已在网格中淡化。`
                : '请先在左侧点击缩略图或使用上方「选页」选择要提取的页面。'
            }}
          </p>
          <div class="bar">
            <input
              v-model="selection"
              placeholder="输入页码范围如 1-3,5 后回车"
              class="grow-input"
              @keydown.enter="selectRange"
            />
            <button type="button" @click="selectRange">选页</button>
          </div>
          <label><input v-model="each" type="checkbox" />每页单独导出为一个 PDF</label>
          <label><input v-model="renumber" type="checkbox" />页码从起始页重新编号</label>
          <label v-if="renumber" class="field-label"
            >起始编号<input v-model.number="start" type="number"
          /></label>
          <button type="button" class="primary" :disabled="!chosen.length" @click="save('partial')">
            提取并生成 PDF
          </button>
        </template>

        <!-- 转图片 -->
        <template v-if="mode === pdfActions[8]">
          <label class="field-label"
            >导出页面范围
            <select v-model="imgScope" aria-label="转图片范围">
              <option value="all">全部页面</option>
              <option value="selected">当前选区</option>
              <option value="odd">奇数页</option>
              <option value="even">偶数页</option>
              <option value="range">指定范围</option>
            </select>
          </label>
          <input
            v-if="imgScope === 'range'"
            v-model="imgRange"
            class="full-w mono"
            placeholder="如 1-4,8-10"
            aria-label="转图片指定页码"
          />
          <div class="field-row">
            <label
              >格式
              <select v-model="format">
                <option value="png">PNG 无损</option>
                <option value="jpeg">JPEG</option>
                <option value="webp">WebP</option>
              </select>
            </label>
            <label
              >分辨率
              <select v-model="scaleMode">
                <option value="zoom">按倍率</option>
                <option value="side">按长边 px</option>
              </select>
            </label>
          </div>
          <label v-if="scaleMode === 'zoom'" class="field-label"
            >缩放倍率
            <select v-model.number="zoom">
              <option :value="1">1×（72 DPI）</option>
              <option :value="1.5">1.5×（108 DPI）</option>
              <option :value="2">2×（144 DPI）</option>
              <option :value="3">3×（216 DPI）</option>
            </select>
          </label>
          <label v-else class="field-label"
            >长边像素（1–4096）<input v-model.number="side" type="number" min="1" max="4096"
          /></label>
          <label v-if="format !== 'png'" class="field-label"
            >质量 {{ quality }}
            <input v-model.number="quality" type="range" min="0.3" max="1" step="0.01" />
          </label>
          <small class="hint"
            >文件名保留原 PDF 页码（如 page-12.png），重复页自动加序号避免覆盖。</small
          >
        </template>

        <!-- 元数据 -->
        <template v-if="mode === pdfActions[9]">
          <label class="field-label"
            >目标源文件
            <select v-model="metaSource" aria-label="元数据源文件">
              <option v-for="src in presentSources" :key="src" :value="src">
                {{ names[src] }}
              </option>
            </select>
          </label>
          <div class="meta-info hint">
            <div>文件：{{ metaReadonly.name }}</div>
            <div>大小：{{ metaReadonly.size }} · 页数：{{ metaReadonly.pages }}</div>
            <div>PDF 版本：{{ metaReadonly.version }} · 页面尺寸：{{ metaReadonly.pageSize }}</div>
            <div>生成程序：{{ metaReadonly.producer }}</div>
          </div>
          <label class="field-label">标题<input v-model="metaFormCurrent.title" /></label>
          <label class="field-label">作者<input v-model="metaFormCurrent.author" /></label>
          <label class="field-label">主题<input v-model="metaFormCurrent.subject" /></label>
          <label class="field-label"
            >关键词（逗号分隔）<input v-model="metaFormCurrent.keywords"
          /></label>
          <label class="field-label"
            >创建者 / 程序<input v-model="metaFormCurrent.creator"
          /></label>
          <div class="bar">
            <button type="button" @click="resetMetaFields(metaSource)">还原原值</button>
            <button type="button" @click="clearMetaFields(metaSource)">清空元数据</button>
          </div>
          <button type="button" class="primary" @click="save('metadata')">
            导出带元数据的副本
          </button>
        </template>

        <small v-if="status" class="status-line" role="status">{{ status }}</small>
      </section>
    </aside>
  </div>

  <div
    v-if="!pages.length"
    class="empty-drop"
    tabindex="0"
    @dragover.prevent.stop
    @drop.prevent.stop="add(Array.from($event.dataTransfer?.files ?? []))"
    @paste.stop="add(Array.from($event.clipboardData?.files ?? []))"
  >
    <FileDrop
      type="pdf"
      :hint="hints[pdfActions.findIndex((a) => a === mode)]"
      accept=".pdf,application/pdf"
      multiple
      :disabled="busy"
      @files="add"
    />
  </div>
</template>

<style scoped>
.password-card {
  flex: none;
  gap: 6px;
}
.context-card {
  padding: 10px 12px;
  gap: 8px;
  flex: none;
}
.range-input {
  width: 165px;
}
.muted-bar {
  font-size: var(--text-caption-size);
}
.selected-bar {
  padding-top: 6px;
  border-top: 1px solid var(--meowv-os-divider);
}
.warn-banner {
  color: light-dark(#92400e, #fcd34d);
  font-size: var(--text-caption-size);
}
.pdf-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 310px;
  gap: 12px;
  flex: 1;
  min-height: 0;
}
.pdf-main-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  gap: 10px;
  overflow: auto;
}
.pdf-params {
  min-height: 0;
  display: flex;
  overflow: hidden;
}
.params-card {
  flex: 1;
  min-height: 0;
  overflow: auto;
  align-items: stretch;
  font-size: 12.5px;
}
.export-inline {
  font-size: var(--text-caption-size);
  padding: 4px 10px !important;
}
.files-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 10px;
  align-content: start;
}
.file-card {
  gap: 10px;
}
.file-card-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.file-card-head strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pages {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
  gap: 10px;
  min-height: 150px;
  flex: 1;
  overflow: auto;
  align-content: start;
}
.pages > div {
  padding: 4px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 10px;
  background: var(--meowv-os-tile);
}
.pages > div.expanded {
  grid-column: 1/-1;
  text-align: center;
}
.pages > div.dimmed {
  opacity: 0.42;
}
.pages > div > button {
  width: 100%;
  flex-direction: column;
  background: transparent !important;
}
.pages button[aria-pressed='true'] {
  box-shadow: inset 0 0 0 2px var(--accent);
  background: var(--meowv-os-selected) !important;
}
.pages small {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.page-item-bar {
  justify-content: center;
  font-size: var(--text-micro-size);
}
.page-item-bar button {
  padding: 2px 6px !important;
  font-size: var(--text-micro-size);
}
.results-card {
  flex: none;
}
.result-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 170px;
  overflow: auto;
}
.result-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--field);
}
.result-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.field-label {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  font-size: var(--text-caption-size);
  color: var(--text-secondary);
}
.field-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.field-row label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-caption-size);
}
.field-row input[type='number'] {
  width: 64px;
}
.grow-label {
  flex: 1;
}
.grow-label input[type='range'] {
  flex: 1;
  background: transparent;
}
.full-w {
  width: 100%;
}
.grid-9-named {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.grid-9-named button {
  padding: 4px !important;
  font-size: var(--text-micro-size);
}
.preset-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}
.preset-grid button {
  padding: 5px !important;
  font-size: var(--text-caption-size);
}
.warn-text {
  color: light-dark(#92400e, #fcd34d);
  font-size: 11.5px;
}
.meta-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px;
  border-radius: 6px;
  background: var(--field);
  font-size: 11.5px;
}
.grow-input {
  flex: 1;
}
.status-line {
  color: var(--text-secondary);
  overflow-wrap: anywhere;
}
.empty-drop {
  flex: 1;
  display: grid;
  min-height: 120px;
}
@container (min-width:781px) {
  .tool-toolbar .inspector-toggle {
    display: none;
  }
}
@container (max-width: 780px) {
  .pdf-workspace {
    display: flex;
    flex-direction: column;
    min-height: 280px;
    position: relative;
    overflow: hidden;
    align-items: stretch;
  }
  .pdf-main-col {
    flex: 1;
    overflow: auto;
  }
  .pages {
    flex: none;
    max-height: none;
    overflow: visible;
  }
  .files-grid {
    flex: none;
  }
  .pdf-params {
    display: none;
  }
  .pdf-params.expanded {
    position: absolute;
    display: flex;
    inset: 0 0 0 auto;
    width: min(100%, 330px);
    overflow: auto;
    z-index: 3;
    background: var(--surface);
    border-radius: var(--radius-card);
    box-shadow: var(--panel-shadow);
  }
  .params-card {
    flex: 1;
    overflow: auto;
  }
}
</style>
