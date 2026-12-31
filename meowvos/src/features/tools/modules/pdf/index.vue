<script setup lang="ts">
import { defaultT } from '@/i18n';
import { actionLabel, actionId } from '../../session/actionIds';
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { dismissToastKey, showToast, type ToastKind } from '@/shared/composables/useToast';
import { useKeyedErrorToast } from '../../shared/notifications';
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
import { pdfActions as getPdfActions } from './actions';

defineOptions({ inheritAttrs: false });
const pdfActions = computed(getPdfActions);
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
  busy = ref(false),
  selection = ref(''),
  delRange = ref(''),
  modeId = ref('arrange'),
  mode = computed({
    get: () => actionLabel('pdf', modeId.value),
    set: (value: string) => {
      modeId.value = actionId('pdf', value) ?? 'arrange';
    },
  }),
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
const lockedQueue = ref<{ file: File; bytes: ArrayBuffer }[]>([]),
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
    ? mode.value === pdfActions.value[0]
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
  if (totalBytes > 80 * 1024 ** 2) return defaultT('tools.pdf.largeMergedPdfProcessingAndExport');
  if (sizes.some((s) => s > 50 * 1024 ** 2)) return defaultT('tools.pdf.includesAPdfOver50Mib');
  return '';
});
useKeyedErrorToast(() => largeFileWarning.value, 'tools-pdf-large-warning', 'warning');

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
      inspector.value = pdfActions.value.findIndex((a) => a === mode.value) > 1;
      if (mode.value === pdfActions.value[0]) fileViewOverride.value = 'auto';
    }
  },
  { immediate: true },
);

function notifyStatus(message: string, kind: ToastKind = 'info') {
  if (!message) return;
  showToast(message, { kind, key: 'tools-pdf-status' });
}

function selectRange() {
  try {
    selected.value = range(selection.value, pages.value);
  } catch (e) {
    notifyStatus(e instanceof Error ? e.message : String(e), 'error');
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
    notifyStatus(defaultT('tools.pdf.appliedToPages', { count: ids.size, label }), 'success');
  } catch (e) {
    notifyStatus(e instanceof Error ? e.message : String(e), 'error');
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
  notifyStatus(
    defaultT('tools.pdf.deletedPagesUseUndoToRestore', { count: ids.length }),
    'success',
  );
}
function deleteRangeInput() {
  try {
    deleteIds(range(delRange.value, pages.value));
  } catch (e) {
    notifyStatus(e instanceof Error ? e.message : String(e), 'error');
  }
}

/* 水印与页码参数实时同步到预览（导出共用 decorate / numFor） */
const hasWatermark = (p: Page) => !!(p.mark || p.logo);
function decorate(p: Page): Page {
  let nextPage = p;
  if (hasWatermark(p) && mode.value === pdfActions.value[4]) {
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
  if (nextPage.numbered && mode.value === pdfActions.value[5]) {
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
  if (mode.value === pdfActions.value[5] && skip.value && pages.value[0]?.id === p.id) {
    d = { ...d, numbered: false };
  }
  return d;
}

const patternMissingN = computed(
  () => pattern.value.trim().length > 0 && !/\{(?:n|02|03)\}/.test(pattern.value),
);
useKeyedErrorToast(
  () => (patternMissingN.value ? defaultT('tools.pdf.missingPageNumbersWillBeAppended') : ''),
  'tools-pdf-pattern-hint',
  'info',
);

const numPresets = computed(() => [
  { label: '1', value: '{n}' },
  { label: '01', value: '{02}' },
  { label: '001', value: '{03}' },
  { label: defaultT('tools.pdf.page1'), value: defaultT('tools.pdf.page') },
  { label: '1 / 10', value: '{n} / {total}' },
  { label: defaultT('tools.pdf.page1Of10'), value: defaultT('tools.pdf.pageOf') },
]);
const wmPositions = computed(() => [
  { label: defaultT('tools.pdf.topLeft'), value: 'tl' },
  { label: defaultT('tools.pdf.topCenter'), value: 'tc' },
  { label: defaultT('tools.pdf.topRight'), value: 'tr' },
  { label: defaultT('tools.pdf.centerLeft'), value: 'ml' },
  { label: defaultT('tools.pdf.center'), value: 'center' },
  { label: defaultT('tools.pdf.centerRight'), value: 'mr' },
  { label: defaultT('tools.pdf.bottomLeft'), value: 'bl' },
  { label: defaultT('tools.pdf.bottomCenter'), value: 'bc' },
  { label: defaultT('tools.pdf.bottomRight'), value: 'br' },
]);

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
    empty ? defaultT('tools.pdf.clearWatermark') : defaultT('tools.pdf.addUpdateWatermark'),
  );
}
function removeWatermark() {
  try {
    const ids = new Set(scopeIds(wmRange.value));
    commit(
      pages.value.map((p) => (ids.has(p.id) ? { ...p, mark: undefined, logo: undefined } : p)),
    );
    notifyStatus(defaultT('tools.pdf.removedWatermarksFromPages', { count: ids.size }), 'success');
  } catch (e) {
    notifyStatus(e instanceof Error ? e.message : String(e), 'error');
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
    notifyStatus(defaultT('tools.pdf.updatedNumbers', { count: ids.size }), 'success');
  } catch (e) {
    notifyStatus(e instanceof Error ? e.message : String(e), 'error');
  }
}
function removePageNumbers() {
  try {
    const ids = new Set(scopeIds(numRange.value));
    commit(pages.value.map((p) => (ids.has(p.id) ? { ...p, numbered: false } : p)));
    notifyStatus(defaultT('tools.pdf.removedPageNumbersFromPages', { count: ids.size }), 'success');
  } catch (e) {
    notifyStatus(e instanceof Error ? e.message : String(e), 'error');
  }
}

async function run(work: (signal: AbortSignal) => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  task = new AbortController();
  try {
    await work(task.signal);
  } catch (e) {
    notifyStatus(
      task.signal.aborted
        ? defaultT('common.canceled')
        : e instanceof Error
          ? e.message
          : String(e),
      task.signal.aborted ? 'info' : 'error',
    );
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
    if (!proxy.doc.numPages || proxy.doc.numPages > 500)
      throw Error(defaultT('tools.pdf.pageLimit'));
    const count = pdfDoc ? pdfDoc.getPageCount() : proxy.doc.numPages;
    if (count + pages.value.length > 500) throw Error(defaultT('tools.pdf.totalExceeds500Pages'));
    const source = docs.length;
    docs.push(pdfDoc);
    readers.push(proxy.doc);
    release.push(proxy.destroy);
    names.push(file.name);
    sizes.push(file.size);
    versions.push(
      new TextDecoder('latin1').decode(bytes.slice(0, 16)).match(/%PDF-([\d.]+)/)?.[1] ??
        defaultT('tools.pdf.unknown'),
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
    if (!pdfDoc) return defaultT('tools.pdf.unlockedForPreview', { name: file.name });
    return null;
  } catch (e) {
    if (proxy) await proxy.destroy();
    if (e instanceof PdfPasswordError) throw e;
    if (looksEncrypted(bytes)) throw new PdfPasswordError(false);
    return (
      file.name +
      ' · ' +
      (e instanceof Error ? e.message : defaultT('tools.pdf.damagedOrOverThePageLimit'))
    );
  }
}

function add(files: File[]) {
  if (!files.length || busy.value) return Promise.resolve();
  return run(async (signal) => {
    const failed: string[] = [];
    for (const file of files) {
      signal.throwIfAborted();
      if (file.size > 128 * 1024 ** 2 || totalBytes + file.size > 256 * 1024 ** 2) {
        failed.push(file.name + defaultT('tools.pdf.sizeLimitExceeded'));
        continue;
      }
      const bytes = await file.arrayBuffer();
      try {
        const note = await loadOne(file, bytes);
        if (note) failed.push(note);
      } catch (e) {
        if (e instanceof PdfPasswordError) {
          lockedQueue.value.push({ file, bytes });
        } else {
          failed.push(file.name + ' · ' + (e instanceof Error ? e.message : String(e)));
        }
      }
    }
    if (pages.value.length) track(mode.value);
    if (failed.length) notifyStatus(failed.join('；'), 'error');
  });
}

const activeLocked = computed(() => lockedQueue.value[0]);
async function unlockCurrent() {
  const item = activeLocked.value;
  if (!item || !passwordInput.value) return;
  const pw = passwordInput.value;
  passwordInput.value = '';
  await run(async () => {
    const note = await loadOne(item.file, item.bytes, pw);
    lockedQueue.value.shift();
    if (note) notifyStatus(note);
    else if (!lockedQueue.value.length)
      notifyStatus(defaultT('tools.pdf.passwordAcceptedFileUnlockedAndAdded'), 'success');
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
        error: size >= 1 ? '' : defaultT('tools.pdf.minPagesPerFile'),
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
useKeyedErrorToast(() => splitGroupsPreview.value.error, 'tools-pdf-split-error');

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
    if (mode.value === pdfActions.value[9]) {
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
    pageSizeText = defaultT('tools.pdf.pagesRedrawnFromEncryptedSource', {
      count: filePages.length,
    });
  }
  return {
    name: names[src] ?? '—',
    size: sizes[src] ? (sizes[src]! / 1024).toFixed(1) + ' KB' : '—',
    pages: String(doc?.getPageCount() ?? filePages.length),
    version: versions[src] ?? defaultT('tools.pdf.unknown'),
    pageSize: pageSizeText,
    producer: doc?.getProducer() || defaultT('tools.pdf.notRecorded'),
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
    if (!proxy) throw Error(defaultT('tools.pdf.missingRendererForEncryptedFilePreview'));
    const clean: Page = { ...p, mark: undefined, logo: undefined, numbered: false };
    const { ctx, ptScale } = await renderBase(proxy, clean, 1800, 0);
    const total = Math.max(1, list.filter((x) => decorate(x).numbered).length);
    annotate(ctx, decorate(p), numFor(p, list), ptScale, total);
    return ctx.canvas;
  };
}

async function save(kind: 'all' | 'partial' | 'split' | 'images' | 'metadata') {
  if (kind !== 'images' && !(await confirmTool(defaultT('tools.pdf.confirmReorder')))) return;
  track(mode.value);
  void run(async (signal) => {
    const files: { blob: Blob; name: string }[] = [];
    const displayList = pages.value.map(previewPage);
    if (kind === 'images') {
      const targets = imageTargets.value;
      if (!targets.length) throw Error(defaultT('tools.pdf.noPagesMatchTheFilter'));
      const used = new Set<string>();
      for (const [i, p] of targets.entries()) {
        signal.throwIfAborted();
        notifyStatus(
          defaultT('tools.pdf.renderingImageOf', { current: i + 1, total: targets.length }),
        );
        const decorated = previewPage(p);
        const proxy = readers[p.source];
        if (!proxy) throw Error(defaultT('tools.pdf.missingPageRenderer'));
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
          if (!(size >= 1)) throw Error(defaultT('tools.pdf.enterAValidNumberOfPages'));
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
        if (!subset.length) throw Error(defaultT('tools.pdf.selectPagesToExtractFirst'));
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
        notifyStatus(
          defaultT('tools.pdf.processingFileOf', { current: i + 1, total: chunks.length }),
        );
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
    notifyStatus(
      defaultT('tools.pdf.filesReady', {
        count: files.length,
        size: (files.reduce((s, f) => s + f.blob.size, 0) / 1024).toFixed(0),
      }),
      'success',
    );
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
  notifyStatus(defaultT('tools.pdf.originalPageOrderRestored'), 'success');
}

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
const labels = computed(() => [
  defaultT('tools.pdf.merge'),
  defaultT('tools.pdf.managePages'),
  defaultT('common.delete'),
  defaultT('tools.pdf.rotate'),
  defaultT('tools.pdf.watermark'),
  defaultT('tools.pdf.pageNumber'),
  defaultT('tools.pdf.split'),
  defaultT('tools.pdf.extract'),
  defaultT('tools.pdf.convert'),
  defaultT('tools.pdf.documentInfo'),
]);
const hints = computed(() => [
  defaultT('tools.pdf.selectMultiplePdfsToMerge'),
  defaultT('tools.pdf.dropAPdfToOrganizePages'),
  defaultT('tools.pdf.selectAPdfToDeletePages'),
  defaultT('tools.pdf.selectAPdfToRotatePages'),
  defaultT('tools.pdf.selectAPdfToWatermark'),
  defaultT('tools.pdf.selectAPdfToNumberPages'),
  defaultT('tools.pdf.selectAPdfToSplit'),
  defaultT('tools.pdf.selectAPdfToExtractPages'),
  defaultT('tools.pdf.exportPdfPagesAsImages'),
  defaultT('tools.pdf.viewAndEditPdfInformation'),
]);
function selectMode(i: number) {
  inspector.value = i > 1;
  mode.value = pdfActions.value[i]!;
  fileViewOverride.value = 'auto';
  track(mode.value);
}
const commands = () =>
  pdfActions.value.map((label, i): Action => [
    actionId('pdf', label)!,
    label,
    () => selectMode(i),
    !busy.value,
  ]);
const track = useToolCommands(props, () => [
  ...commands(),
  ['add', defaultT('tools.pdf.addPdf'), () => picker.value?.open(), !busy.value, 'file'],
]);
const toolbarItems = computed<ToolBarOption[]>(() =>
  toolbarOrder.map((i) => {
    const label = pdfActions.value[i]!;
    const id = actionId('pdf', label)!;
    return {
      id,
      label: labels.value[i]!,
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
    mode.value === pdfActions.value[6]
      ? 'split'
      : mode.value === pdfActions.value[7]
        ? 'partial'
        : mode.value === pdfActions.value[8]
          ? 'images'
          : mode.value === pdfActions.value[9]
            ? 'metadata'
            : 'all',
  );
}
const canExport = computed(
  () =>
    !!pages.value.length &&
    (mode.value !== pdfActions.value[7] || !!chosen.value.length) &&
    (mode.value !== pdfActions.value[8] || !!imageTargets.value.length) &&
    (mode.value !== pdfActions.value[6] || !splitGroupsPreview.value.error),
);
useFileCommands(props, busy, () => canExport.value, saveCurrent, { past, future, undo, redo });
onBeforeUnmount(() => {
  dismissToastKey('tools-pdf-status');
  task.abort();
  release.forEach((dispose) => void dispose());
});
</script>

<template>
  <nav class="bar tool-toolbar" :aria-label="defaultT('common.actions')">
    <ToolOverflowBar :items="toolbarItems" :active-id="activeActionId" />
    <span style="flex: 1" data-toolbar-spacer />
    <button
      v-if="pages.length"
      class="inspector-toggle"
      :aria-expanded="inspector"
      @click="inspector = !inspector"
    >
      {{ defaultT('tools.pdf.optionsAndExport') }}
    </button>
    <ImportFiles
      ref="picker"
      :label="defaultT('tools.pdf.addPdf')"
      accept=".pdf,application/pdf"
      multiple
      :disabled="busy"
      :primary="false"
      @files="add"
    />
    <button v-if="busy" @click="task.abort()">{{ defaultT('common.cancel') }}</button>
  </nav>
  <div v-if="lockedQueue.length" class="tool-card password-card">
    <form class="bar" @submit.prevent="unlockCurrent">
      <strong>🔒 {{ activeLocked?.file.name }}</strong>
      <input
        v-model="passwordInput"
        type="password"
        autocomplete="off"
        :placeholder="defaultT('tools.pdf.enterPdfPassword')"
        :aria-label="defaultT('tools.pdf.pdfPassword')"
      />
      <button type="submit" class="primary" :disabled="!passwordInput || busy">
        {{ defaultT('tools.pdf.unlock') }}
      </button>
      <button type="button" @click="skipLocked">{{ defaultT('tools.pdf.skipThisFile') }}</button>
    </form>
    <small class="hint">{{ defaultT('tools.pdf.thePasswordStaysInMemoryFor') }}</small>
  </div>
  <small v-if="pages.length && mode !== pdfActions[8]" class="hint">{{
    defaultT('tools.pdf.reorderWarning')
  }}</small>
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
            {{ selected.length ? defaultT('tools.pdf.deselect') : defaultT('tools.pdf.selectAll') }}
          </button>
          <input
            v-model="selection"
            class="range-input mono"
            :placeholder="defaultT('tools.pdf.pagesEG135')"
            :aria-label="defaultT('tools.pdf.choosePageRange')"
            @keydown.enter="selectRange"
          />
          <button type="button" @click="selectRange">
            {{ defaultT('tools.pdf.selectPages') }}
          </button>
          <button type="button" @click="selectParity('odd')">
            {{ defaultT('tools.pdf.oddPages') }}
          </button>
          <button type="button" @click="selectParity('even')">
            {{ defaultT('tools.pdf.evenPages') }}
          </button>
          <select v-model="sourceFilter" :aria-label="defaultT('tools.pdf.source')">
            <option :value="-1">{{ defaultT('tools.pdf.allSources') }}</option>
            <option v-for="(name, i) in names" :key="i" :value="i">{{ name }}</option>
          </select>
          <span style="flex: 1" />
          <div class="seg" role="group" :aria-label="defaultT('tools.pdf.switchView')">
            <button type="button" :aria-pressed="!showFiles" @click="fileViewOverride = 'pages'">
              {{ defaultT('tools.pdf.pages') }}
            </button>
            <button type="button" :aria-pressed="showFiles" @click="fileViewOverride = 'files'">
              {{ defaultT('tools.pdf.file') }}
            </button>
          </div>
        </div>

        <div v-if="chosen.length" class="bar selected-bar">
          <strong>{{
            defaultT('tools.pdf.selectedCount', { count: chosen.length })
          }}</strong><button @click="selectMode(7)">
            {{ defaultT('tools.pdf.extractSelected') }}
          </button>
          <button
            type="button"
            :title="defaultT('tools.pdf.90Counterclockwise')"
            @click="changeSelection((p) => ({ ...p, angle: (p.angle + 270) % 360 }))"
          >
            {{ defaultT('tools.pdf.left') }}
          </button>
          <button
            type="button"
            :title="defaultT('tools.pdf.90Clockwise')"
            @click="changeSelection((p) => ({ ...p, angle: (p.angle + 90) % 360 }))"
          >
            {{ defaultT('tools.pdf.right') }}
          </button>
          <button type="button" :disabled="pages.length + chosen.length > 500" @click="duplicate">
            {{ defaultT('tools.pdf.duplicatePage') }}
          </button>
          <button
            type="button"
            @click="
              commit(pages.filter((p) => !selected.includes(p.id)));
              selected = [];
            "
          >
            {{ defaultT('tools.pdf.deleteSelected') }}
          </button>
          <label
            ><input v-model="insert" type="checkbox" />{{
              defaultT('tools.pdf.insertFilesAfterSelection')
            }}</label
          >
          <button type="button" @click="selected = []">{{ defaultT('tools.pdf.deselect') }}</button>
        </div>
        <div v-else class="hint muted-bar">
          {{ defaultT('tools.pdf.emptySelectionHint') }}
          <label v-if="pages.length"
            ><input v-model="insert" type="checkbox" />{{
              defaultT('tools.pdf.insertAfterSelection')
            }}</label
          >
        </div>
      </div>

      <!-- 文件视图 -->
      <div v-if="showFiles" class="files-grid">
        <div v-for="src in presentSources" :key="src" class="tool-card file-card">
          <div class="file-card-head">
            <strong :title="names[src]">{{ names[src] }}</strong>
            <span class="hint"
              >{{ pages.filter((p) => p.source === src).length }}
              {{ defaultT('tools.pdf.pageCountSeparator') }}
              {{ (sizes[src]! / 1024).toFixed(0) }} KB</span
            >
          </div>
          <div class="bar">
            <button
              type="button"
              :disabled="busy || presentSources.indexOf(src) === 0"
              @click="moveSourceOrder(src, -1)"
            >
              {{ defaultT('tools.pdf.moveForward') }}
            </button>
            <button
              type="button"
              :disabled="busy || presentSources.indexOf(src) === presentSources.length - 1"
              @click="moveSourceOrder(src, 1)"
            >
              {{ defaultT('tools.pdf.moveBack') }}
            </button>
            <button
              type="button"
              @click="
                sourceFilter = src;
                fileViewOverride = 'pages';
              "
            >
              {{ defaultT('tools.pdf.viewPage') }}
            </button>
            <button
              type="button"
              @click="
                commit(pages.filter((p) => p.source !== src));
                selected = [];
              "
            >
              {{ defaultT('tools.pdf.removeEntireFile') }}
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
            <small
              >{{ i + 1 }} · {{ names[p.source] }}
              {{ defaultT('tools.pdf.sourcePage', { page: p.index + 1 }) }}</small
            >
          </button>
          <div class="bar page-item-bar">
            <button
              type="button"
              :disabled="busy || !i"
              :title="defaultT('tools.pdf.moveBackOnePage')"
              @click="commit(move(pages, i, i - 1))"
            >
              {{ defaultT('tools.pdf.moveForward') }}
            </button>
            <button
              type="button"
              :disabled="busy || i === pages.length - 1"
              :title="defaultT('tools.pdf.moveForwardOnePage')"
              @click="commit(move(pages, i, i + 1))"
            >
              {{ defaultT('tools.pdf.moveBack') }}
            </button>
            <button v-if="expanded" type="button" @click="expanded = 0">
              {{ defaultT('tools.pdf.overview') }}
            </button>
          </div>
        </div>
      </div>

      <!-- 结果确认列表 -->
      <section v-if="results.length" class="tool-card results-card">
        <div class="tool-card-head">
          <span>{{ defaultT('tools.pdf.downloadCount', { count: results.length }) }}</span>
          <div class="bar">
            <button type="button" class="primary" @click="downloadZip">
              {{ defaultT('tools.pdf.downloadZip') }}
            </button>
            <button type="button" @click="results = []">{{ defaultT('common.close') }}</button>
          </div>
        </div>
        <div class="result-list">
          <div v-for="item in results" :key="item.name" class="result-item">
            <span class="mono result-name" :title="item.name">{{ item.name }}</span>
            <small class="hint">{{ Math.max(1, Math.round(item.blob.size / 1024)) }} KB</small>
            <button type="button" @click="downloadOne(item)">
              {{ defaultT('tools.pdf.download') }}
            </button>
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
                ? defaultT('tools.pdf.exportFiles', { count: splitGroupsPreview.count })
                : mode === pdfActions[7]
                  ? defaultT('tools.pdf.exportSelectedPdf')
                  : mode === pdfActions[8]
                    ? defaultT('tools.pdf.exportImages', { count: imageTargets.length })
                    : defaultT('tools.pdf.exportPdf')
            }}
          </button>
        </div>

        <!-- 合并 -->
        <template v-if="mode === pdfActions[0]">
          <p class="hint">
            {{
              defaultT('tools.pdf.reorderHint', {
                files: presentSources.length,
                pages: pages.length,
              })
            }}
          </p>
          <div class="bar">
            <button type="button" @click="fileViewOverride = 'files'">
              {{ defaultT('tools.pdf.fileOrder') }}
            </button>
            <button type="button" @click="fileViewOverride = 'pages'">
              {{ defaultT('tools.pdf.pageOrder') }}
            </button>
          </div>
        </template>

        <!-- 整理 -->
        <template v-if="mode === pdfActions[1]">
          <p class="hint">
            {{ defaultT('tools.pdf.dragThumbnailsOrUseTheMove') }}
          </p>
          <button type="button" @click="restoreOriginalOrder">
            {{ defaultT('tools.pdf.restoreOriginalPageOrder') }}
          </button>
        </template>

        <!-- 删除 -->
        <template v-if="mode === pdfActions[2]">
          <label class="field-label"
            >{{ defaultT('tools.pdf.deleteByPageNumber') }}
            <input
              v-model="delRange"
              :placeholder="defaultT('tools.pdf.eG135Or')"
              :aria-label="defaultT('tools.pdf.pageRangeToDelete')"
            />
          </label>
          <div class="bar">
            <button type="button" :disabled="!delRange.trim()" @click="deleteRangeInput">
              {{ defaultT('tools.pdf.deleteRange') }}
            </button>
            <button
              type="button"
              :disabled="!chosen.length"
              @click="
                commit(pages.filter((p) => !selected.includes(p.id)));
                selected = [];
              "
            >
              {{ defaultT('tools.pdf.deleteCount', { count: chosen.length }) }}
            </button>
          </div>
          <small class="hint">{{
            defaultT('tools.pdf.deletedPagesDisappearImmediatelyClickUndo')
          }}</small>
        </template>

        <!-- 旋转 -->
        <template v-if="mode === pdfActions[3]">
          <p class="hint">{{ defaultT('tools.pdf.rotationIsAddedToSelectedPages') }}</p>
          <div class="bar">
            <button
              type="button"
              class="primary"
              @click="
                applyToScope(
                  (p) => ({ ...p, angle: (p.angle + 90) % 360 }),
                  '',
                  defaultT('tools.pdf.90Clockwise'),
                )
              "
            >
              {{ defaultT('tools.pdf.90Clockwise') }}
            </button>
            <button
              type="button"
              class="primary"
              @click="
                applyToScope(
                  (p) => ({ ...p, angle: (p.angle + 180) % 360 }),
                  '',
                  defaultT('tools.pdf.rotate180'),
                )
              "
            >
              {{ defaultT('tools.pdf.rotate180') }}
            </button>
            <button
              type="button"
              class="primary"
              @click="
                applyToScope(
                  (p) => ({ ...p, angle: (p.angle + 270) % 360 }),
                  '',
                  defaultT('tools.pdf.90Counterclockwise'),
                )
              "
            >
              {{ defaultT('tools.pdf.90Counterclockwise') }}
            </button>
          </div>
          <div class="bar">
            <button
              type="button"
              @click="applyToScope((p) => ({ ...p, angle: 0 }), '', defaultT('tools.pdf.resetTo0'))"
            >
              {{ defaultT('tools.pdf.restoreOriginalOrientation') }}
            </button>
          </div>
          <small class="hint">{{
            defaultT('tools.pdf.rotationScope', { total: pages.length, count: chosen.length })
          }}</small>
        </template>

        <!-- 水印 -->
        <template v-if="mode === pdfActions[4]">
          <MarkImage v-model="logo" />
          <label class="field-label"
            >{{ defaultT('tools.pdf.textWatermark') }}
            <input
              :aria-label="defaultT('tools.pdf.pdfWatermarkText')"
              v-model="mark"
              class="full-w"
              :placeholder="defaultT('tools.pdf.enterWatermarkTextCanIncludeA')"
            />
          </label>
          <div class="field-row">
            <label
              >{{ defaultT('tools.pdf.fontSizePt')
              }}<input v-model.number="markSize" type="number" min="8" max="180"
            /></label>
            <label
              >{{ defaultT('tools.pdf.color')
              }}<input
                v-model="markColor"
                type="color"
                :aria-label="defaultT('tools.pdf.watermarkColor')"
            /></label>
          </div>
          <div class="field-row">
            <label class="grow-label"
              >{{ defaultT('tools.pdf.opacity') }} {{ Math.round(markOpacity * 100) }}%
              <input v-model.number="markOpacity" type="range" min="0.05" max="1" step="0.01" />
            </label>
            <label
              >Logo %<input v-model.number="logoScale" type="number" min="20" max="200"
            /></label>
          </div>
          <div class="field-row">
            <label class="field-label grow-label"
              >{{ defaultT('tools.pdf.rotation') }} {{ wmAngle }}°<input
                v-model.number="wmAngle"
                type="range"
                min="-180"
                max="180"
            /></label>
          </div>
          <div class="wm-pos-row">
            <small class="hint">{{ defaultT('common.location') }}</small>
            <div
              class="grid-9-named"
              role="group"
              :aria-label="defaultT('tools.pdf.watermarkPositionGrid')"
            >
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
            >{{ defaultT('tools.pdf.pageRangeOptional') }}
            <input
              v-model="wmRange"
              :placeholder="defaultT('tools.pdf.eG135Leave')"
              :aria-label="defaultT('tools.pdf.watermarkPageRange')"
            />
          </label>
          <div class="bar">
            <button type="button" class="primary" @click="applyWatermark">
              {{ defaultT('tools.pdf.applyTo')
              }}{{
                wmRange.trim()
                  ? defaultT('tools.pdf.range')
                  : chosen.length
                    ? defaultT('tools.pdf.selection', { count: chosen.length })
                    : defaultT('tools.pdf.allPages')
              }}
            </button>
            <button type="button" @click="removeWatermark">
              {{ defaultT('tools.pdf.removeWatermarksInRange') }}
            </button>
          </div>
          <small class="hint">{{
            defaultT('tools.pdf.styleChangesUpdateWatermarkedPagesIn')
          }}</small>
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
            >{{ defaultT('tools.pdf.formatSupports') }}
            <input
              v-model="pattern"
              class="full-w mono"
              maxlength="60"
              :aria-label="defaultT('tools.pdf.pageNumberFormat')"
            />
          </label>
          <div class="field-row">
            <label
              >{{ defaultT('tools.pdf.startNumber') }}<input v-model.number="start" type="number"
            /></label>
            <label
              >{{ defaultT('tools.pdf.fontSizePt')
              }}<input v-model.number="numSize" type="number" min="6" max="48"
            /></label>
          </div>
          <label
            ><input v-model="skip" type="checkbox" />{{ defaultT('tools.pdf.skipCover') }}</label
          >
          <label class="field-label"
            >{{ defaultT('tools.pdf.position6Options') }}
            <select v-model="position" :aria-label="defaultT('tools.pdf.pageNumberPosition')">
              <option value="tl">{{ defaultT('tools.pdf.topLeft') }}</option>
              <option value="tc">{{ defaultT('tools.pdf.topCenter2') }}</option>
              <option value="tr">{{ defaultT('tools.pdf.topRight') }}</option>
              <option value="bl">{{ defaultT('tools.pdf.bottomLeft') }}</option>
              <option value="bc">{{ defaultT('tools.pdf.bottomCenter2') }}</option>
              <option value="br">{{ defaultT('tools.pdf.bottomRight') }}</option>
            </select>
          </label>
          <label class="field-label"
            >{{ defaultT('tools.pdf.pageRangeOptional') }}
            <input
              v-model="numRange"
              :placeholder="defaultT('tools.pdf.eG2810Leave')"
              :aria-label="defaultT('tools.pdf.numberingRange')"
            />
          </label>
          <div class="bar">
            <button type="button" class="primary" @click="applyPageNumbers">
              {{ defaultT('tools.pdf.addUpdateNumbers') }}
            </button>
            <button type="button" @click="removePageNumbers">
              {{ defaultT('tools.pdf.removeNumbers') }}
            </button>
          </div>
          <small class="hint">{{ defaultT('tools.pdf.formatPositionAndSizeUpdateLive') }}</small>
        </template>

        <!-- 拆分 -->
        <template v-if="mode === pdfActions[6]">
          <div class="seg" role="group" :aria-label="defaultT('tools.pdf.splitMode')">
            <button
              type="button"
              :aria-pressed="splitKind === 'count'"
              @click="splitKind = 'count'"
            >
              {{ defaultT('tools.pdf.everyNPages') }}
            </button>
            <button type="button" :aria-pressed="splitKind === 'page'" @click="splitKind = 'page'">
              {{ defaultT('tools.pdf.oneFilePerPage') }}
            </button>
            <button
              type="button"
              :aria-pressed="splitKind === 'groups'"
              @click="splitKind = 'groups'"
            >
              {{ defaultT('tools.pdf.groups') }}
            </button>
            <button
              type="button"
              :aria-pressed="splitKind === 'ranges'"
              @click="splitKind = 'ranges'"
            >
              {{ defaultT('tools.pdf.customRanges') }}
            </button>
          </div>
          <label v-if="splitKind === 'count'" class="field-label"
            >{{ defaultT('tools.pdf.pagesPerFile') }}
            <input v-model.number="group" type="number" min="1" />
          </label>
          <label v-if="splitKind === 'groups'" class="field-label"
            >{{ defaultT('tools.pdf.groupsSeparateWithSemicolons') }}
            <input v-model="groupsText" class="full-w mono" placeholder="1-3;4-8;9-12" />
          </label>
          <label v-if="splitKind === 'ranges'" class="field-label"
            >{{ defaultT('tools.pdf.commaSeparatedRangesOnePdfPer') }}
            <input v-model="rangesText" class="full-w mono" placeholder="1-3,5,8-10" />
          </label>
          <small v-else class="hint">{{
            defaultT('tools.pdf.splitCount', { count: splitGroupsPreview.count })
          }}</small>
          <button
            type="button"
            class="primary"
            :disabled="!!splitGroupsPreview.error || !splitGroupsPreview.count"
            @click="save('split')"
          >
            {{ defaultT('tools.pdf.createSplitFiles') }}
          </button>
        </template>

        <!-- 提取 -->
        <template v-if="mode === pdfActions[7]">
          <p class="hint">
            {{
              chosen.length
                ? defaultT('tools.pdf.selectedHint', { count: chosen.length })
                : defaultT('tools.pdf.clickThumbnailsOnTheLeftOr')
            }}
          </p>
          <div class="bar">
            <input
              v-model="selection"
              :placeholder="defaultT('tools.pdf.enterAPageRangeSuchAs')"
              class="grow-input"
              @keydown.enter="selectRange"
            />
            <button type="button" @click="selectRange">
              {{ defaultT('tools.pdf.selectPages') }}
            </button>
          </div>
          <label
            ><input v-model="each" type="checkbox" />{{
              defaultT('tools.pdf.exportEachPageToASeparate')
            }}</label
          >
          <label
            ><input v-model="renumber" type="checkbox" />{{
              defaultT('tools.pdf.renumberPagesFromStartingNumber')
            }}</label
          >
          <label v-if="renumber" class="field-label"
            >{{ defaultT('tools.pdf.startingNumber') }}<input v-model.number="start" type="number"
          /></label>
          <button type="button" class="primary" :disabled="!chosen.length" @click="save('partial')">
            {{ defaultT('tools.pdf.extractToPdf') }}
          </button>
        </template>

        <!-- 转图片 -->
        <template v-if="mode === pdfActions[8]">
          <label class="field-label"
            >{{ defaultT('tools.pdf.pageRangeToExport') }}
            <select v-model="imgScope" :aria-label="defaultT('tools.pdf.pagesToConvert')">
              <option value="all">{{ defaultT('tools.pdf.allPages2') }}</option>
              <option value="selected">{{ defaultT('tools.pdf.selection2') }}</option>
              <option value="odd">{{ defaultT('tools.pdf.oddPages') }}</option>
              <option value="even">{{ defaultT('tools.pdf.evenPages') }}</option>
              <option value="range">{{ defaultT('tools.pdf.customRanges') }}</option>
            </select>
          </label>
          <input
            v-if="imgScope === 'range'"
            v-model="imgRange"
            class="full-w mono"
            :placeholder="defaultT('tools.pdf.eG14810')"
            :aria-label="defaultT('tools.pdf.customPagesToConvert')"
          />
          <div class="field-row">
            <label
              >{{ defaultT('tools.pdf.format') }}
              <select v-model="format">
                <option value="png">{{ defaultT('tools.pdf.losslessPng') }}</option>
                <option value="jpeg">JPEG</option>
                <option value="webp">WebP</option>
              </select>
            </label>
            <label
              >{{ defaultT('tools.pdf.resolution') }}
              <select v-model="scaleMode">
                <option value="zoom">{{ defaultT('tools.pdf.byScale') }}</option>
                <option value="side">{{ defaultT('tools.pdf.byLongestEdgePx') }}</option>
              </select>
            </label>
          </div>
          <label v-if="scaleMode === 'zoom'" class="field-label"
            >{{ defaultT('tools.pdf.scaleFactor') }}
            <select v-model.number="zoom">
              <option :value="1">1×（72 DPI）</option>
              <option :value="1.5">1.5×（108 DPI）</option>
              <option :value="2">2×（144 DPI）</option>
              <option :value="3">3×（216 DPI）</option>
            </select>
          </label>
          <label v-else class="field-label"
            >{{ defaultT('tools.pdf.longestEdge14096Px')
            }}<input v-model.number="side" type="number" min="1" max="4096"
          /></label>
          <label v-if="format !== 'png'" class="field-label"
            >{{ defaultT('tools.pdf.quality') }} {{ quality }}
            <input v-model.number="quality" type="range" min="0.3" max="1" step="0.01" />
          </label>
          <small class="hint">{{ defaultT('tools.pdf.fileNamesKeepOriginalPageNumbers') }}</small>
        </template>

        <!-- 元数据 -->
        <template v-if="mode === pdfActions[9]">
          <label class="field-label"
            >{{ defaultT('tools.pdf.sourceFile') }}
            <select v-model="metaSource" :aria-label="defaultT('tools.pdf.metadataSourceFile')">
              <option v-for="src in presentSources" :key="src" :value="src">
                {{ names[src] }}
              </option>
            </select>
          </label>
          <div class="meta-info hint">
            <div>{{ defaultT('tools.pdf.fileNameLabel') }}{{ metaReadonly.name }}</div>
            <div>
              {{ defaultT('tools.pdf.size') }}{{ metaReadonly.size }}
              {{ defaultT('tools.pdf.pageCountLabel') }}{{ metaReadonly.pages }}
            </div>
            <div>
              {{ defaultT('tools.pdf.pdfVersion') }}{{ metaReadonly.version }}
              {{ defaultT('tools.pdf.pageSize') }}{{ metaReadonly.pageSize }}
            </div>
            <div>{{ defaultT('tools.pdf.producer') }}{{ metaReadonly.producer }}</div>
          </div>
          <label class="field-label"
            >{{ defaultT('tools.pdf.title') }}<input v-model="metaFormCurrent.title"
          /></label>
          <label class="field-label"
            >{{ defaultT('tools.pdf.author') }}<input v-model="metaFormCurrent.author"
          /></label>
          <label class="field-label"
            >{{ defaultT('tools.pdf.subject') }}<input v-model="metaFormCurrent.subject"
          /></label>
          <label class="field-label"
            >{{ defaultT('tools.pdf.keywordsCommaSeparated')
            }}<input v-model="metaFormCurrent.keywords"
          /></label>
          <label class="field-label"
            >{{ defaultT('tools.pdf.creatorApplication') }}<input v-model="metaFormCurrent.creator"
          /></label>
          <div class="bar">
            <button type="button" @click="resetMetaFields(metaSource)">
              {{ defaultT('tools.pdf.restoreOriginals') }}
            </button>
            <button type="button" @click="clearMetaFields(metaSource)">
              {{ defaultT('tools.pdf.clearMetadata') }}
            </button>
          </div>
          <button type="button" class="primary" @click="save('metadata')">
            {{ defaultT('tools.pdf.exportCopyWithMetadata') }}
          </button>
        </template>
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
    background: var(--glass-bg);
    -webkit-backdrop-filter: saturate(var(--glass-saturation)) blur(var(--glass-blur));
    backdrop-filter: saturate(var(--glass-saturation)) blur(var(--glass-blur));
    border-radius: var(--radius-card);
    box-shadow: var(--glass-shadow);
  }
  .params-card {
    flex: 1;
    overflow: auto;
  }
}
</style>
