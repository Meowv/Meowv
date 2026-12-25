<script setup lang="ts">
import { escapeSearch } from '../shared/keyboard';
import { nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from 'pdfjs-dist';
import type { PDFViewer, EventBus, PDFLinkService } from 'pdfjs-dist/web/pdf_viewer.mjs';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'pdfjs-dist/web/pdf_viewer.css';
import { defaultT as t } from '@/i18n';
import PreviewToolbar from '../shared/PreviewToolbar.vue';
import { UiIcon } from '@/shared/icons';
import { isPopupEscape } from '@/shared/windows/popupFocus';
import { drawPdfPage, flattenOutline, printPdf } from './pdfTools';

const props = defineProps<{ file: File }>();
const emit = defineEmits<{ ready: []; failed: [] }>();
const toolbar = ref<InstanceType<typeof PreviewToolbar>>();
const container = ref<HTMLDivElement>();
const pages = ref(0),
  current = ref(1),
  zoom = ref('page-width'),
  single = ref(false);
const panel = ref<'outline' | 'thumbs' | 'print'>();
const outline = ref<ReturnType<typeof flattenOutline>>([]);
const query = ref(''),
  matches = ref(''),
  password = ref('');
const passwordState = ref<'password' | 'wrongPassword'>();
const printing = ref(false),
  canPrint = ref(false),
  first = ref(1),
  last = ref(1);
const message = ref('');
const scope = new AbortController();
const { signal } = scope;
let unlock: ((value: string) => void) | undefined;
let task: PDFDocumentLoadingTask | undefined,
  doc: PDFDocumentProxy | undefined,
  viewer: PDFViewer | undefined,
  events: EventBus | undefined,
  links: PDFLinkService | undefined;
let resize: ResizeObserver | undefined;
let ready = false;
let stopMode: (() => void) | undefined;
function submit() {
  const value = password.value;
  password.value = '';
  passwordState.value = undefined;
  unlock?.(value);
  unlock = undefined;
}
function jump(page: number) {
  if (viewer && Number.isInteger(page) && page >= 1 && page <= pages.value)
    viewer.currentPageNumber = page;
}
function pageKey(event: KeyboardEvent) {
  const area = container.value;
  if (
    !area ||
    (event.target !== area &&
      !(event.target instanceof Element && event.target.matches('.textLayer'))) ||
    !single.value ||
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.shiftKey
  )
    return;
  // 高倍率时先在当前页内滚动，到达边界后才翻页。
  const forward = event.key === 'PageDown';
  if (!forward && event.key !== 'PageUp') return;
  if (forward ? area.scrollTop + area.clientHeight < area.scrollHeight - 1 : area.scrollTop > 1)
    return;
  event.preventDefault();
  event.stopPropagation();
  if (forward && current.value < pages.value) jump(current.value + 1);
  else if (!forward && current.value > 1) {
    jump(current.value - 1);
    area.scrollTop = area.scrollHeight;
  }
}
function changePage(event: Event) {
  const input = event.target as HTMLInputElement;
  jump(input.valueAsNumber);
  input.value = String(current.value);
}
function find(again = false, previous = false) {
  matches.value = '';
  events?.dispatch('find', {
    source: events,
    type: again ? 'again' : '',
    query: query.value,
    findPrevious: previous,
    highlightAll: true,
    caseSensitive: false,
    entireWord: false,
    matchDiacritics: false,
  });
}
watch(query, () => find());
watch(zoom, () => {
  if (viewer) viewer.currentScaleValue = zoom.value;
});
function closePanel(event: KeyboardEvent) {
  if (!panel.value || !isPopupEscape(event)) return;
  event.preventDefault();
  event.stopPropagation();
  panel.value = undefined;
  container.value?.focus({ preventScroll: true });
}
function finishNavigation(event: MouseEvent) {
  // 只有覆盖正文的浮层需要收起，宽窗下保留并排目录。
  const nav = (event.currentTarget as HTMLElement).closest('nav');
  if (!nav || getComputedStyle(nav).position !== 'absolute') return;
  panel.value = undefined;
  toolbar.value?.collapse();
  container.value?.focus({ preventScroll: true });
}
function toggle(name: typeof panel.value) {
  if (name === 'thumbs' && panel.value !== name)
    start.value = 1 + 8 * Math.floor((current.value - 1) / 8);
  if (name === 'print' && panel.value !== name && pages.value > 32) {
    first.value = current.value;
    last.value = Math.min(pages.value, current.value + 31);
  }
  panel.value = panel.value === name ? undefined : name;
}
function displayCount({ matchesCount }: { matchesCount: { current: number; total: number } }) {
  matches.value = matchesCount.current + ' / ' + matchesCount.total;
}
const thumbs = ref<HTMLElement>(),
  start = ref(1);
watch([panel, start], async ([mode, from], _, onCleanup) => {
  if (mode !== 'thumbs' || !doc) return;
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  await nextTick();
  try {
    for (const canvas of thumbs.value?.querySelectorAll('canvas') ?? []) {
      await drawPdfPage(doc, from++, canvas, 160, controller.signal);
    }
  } catch {
    if (!controller.signal.aborted) message.value = t('preview.decode-failed');
  }
});
async function print() {
  if (!doc || printing.value || !canPrint.value) return;
  printing.value = true;
  message.value = '';
  try {
    await printPdf(doc, first.value, last.value, signal);
  } catch {
    if (!signal.aborted) message.value = t('preview.printError');
  } finally {
    printing.value = false;
  }
}
onMounted(async () => {
  try {
    const pdf = await import('pdfjs-dist');
    if (signal.aborted) return;
    pdf.GlobalWorkerOptions.workerSrc = workerUrl;
    const [web, data] = await Promise.all([
      import('pdfjs-dist/web/pdf_viewer.mjs'),
      props.file.arrayBuffer(),
    ]);
    if (signal.aborted) return;
    const assets = new URL(
      import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/assets/pdf/',
      location.origin,
    ).href;
    task = pdf.getDocument({
      data,
      enableXfa: false,
      useWasm: false,
      maxImageSize: 24000000,
      cMapUrl: assets + 'cmaps/',
      standardFontDataUrl: assets + 'standard_fonts/',
      wasmUrl: assets + 'wasm/',
    });
    task.onPassword = (update: (value: string) => void, reason: number) => {
      if (signal.aborted) return;
      unlock = update;
      passwordState.value =
        reason === pdf.PasswordResponses.INCORRECT_PASSWORD ? 'wrongPassword' : 'password';
    };
    doc = await task.promise;
    if (signal.aborted) return;
    if (doc.numPages > 5000) {
      await task.destroy();
      task = undefined;
      message.value = t('preview.limit');
      return;
    }
    const bus = new web.EventBus();
    events = bus;
    // 目录只负责定位，保留工具栏选定的缩放，避免窄窗收起目录时重复重绘文本层。
    const linkService = new web.PDFLinkService({ eventBus: bus, ignoreDestinationZoom: true });
    links = linkService;
    linkService.externalLinkEnabled = false;
    const findController = new web.PDFFindController({ eventBus: bus, linkService });
    const options = {
      container: container.value!,
      eventBus: bus,
      linkService,
      findController,
      abortSignal: signal,
      enablePermissions: true,
      enableAutoLinking: false,
      annotationMode: pdf.AnnotationMode.DISABLE,
      annotationEditorMode: pdf.AnnotationEditorType.DISABLE,
      maxCanvasPixels: 4096000,
      maxCanvasDim: 4096,
      enableDetailCanvas: false,
    };
    const instance = new web.PDFViewer(options);
    viewer = instance;
    linkService.setViewer(instance);
    linkService.setDocument(doc);
    bus.on('pagesinit', () => {
      if (signal.aborted) return;
      pages.value = doc!.numPages;
      last.value = Math.min(32, pages.value);
      instance.currentScaleValue = zoom.value;
      canPrint.value = instance.printingAllowed;
      resize = new ResizeObserver(() => {
        if (!signal.aborted && zoom.value.startsWith('page-'))
          instance.currentScaleValue = zoom.value;
      });
      resize.observe(container.value!);
    });
    bus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => {
      current.value = pageNumber;
    });
    bus.on('pagerendered', ({ error }: { error: unknown }) => {
      if (signal.aborted) return;
      if (error) {
        message.value = t('preview.decode-failed');
        return;
      }
      if (!ready) {
        ready = true;
        emit('ready');
      }
    });
    bus.on('updatefindmatchescount', displayCount);
    bus.on('updatefindcontrolstate', displayCount);
    stopMode = watch(single, (value) => {
      if (!signal.aborted)
        instance.scrollMode = value ? web.ScrollMode.PAGE : web.ScrollMode.VERTICAL;
    });
    await doc.getPage(1);
    if (signal.aborted) return;
    instance.setDocument(doc);
    void doc
      .getOutline()
      .then((items) => {
        if (items && !signal.aborted) outline.value = flattenOutline(items);
      })
      .catch(() => {});
  } catch {
    if (!signal.aborted) emit('failed');
  }
});
onBeforeUnmount(() => {
  stopMode?.();
  scope.abort();
  resize?.disconnect();
  unlock = undefined;
  password.value = '';
  if (viewer?.pdfDocument) {
    // @ts-expect-error PDF.js 6 的实现用 null 清理页面与查找器，声明只列出文档参数。
    viewer.setDocument(null);
  }
  void task?.destroy().catch(() => {});
});
</script>
<template>
  <div class="pdf" @keydown.esc="closePanel">
    <form v-if="passwordState" class="password" @submit.prevent="submit">
      <label
        >{{ t('preview.' + passwordState)
        }}<input type="password" v-model="password" autocomplete="off"
      /></label>
      <button class="meowv-os-secondary-button">{{ t('preview.unlock') }}</button>
    </form>
    <PreviewToolbar v-else-if="pages" ref="toolbar">
      <button
        :aria-label="t('preview.prevPage')"
        :title="t('preview.prevPage')"
        :disabled="current <= 1"
        @click="jump(current - 1)"
      >
        <UiIcon name="chevron-left" :size="16" />
      </button>
      <label
        ><input
          class="page-input"
          type="number"
          min="1"
          :max="pages"
          :value="current"
          @change="changePage"
          :aria-label="t('preview.page')"
        />
        / {{ pages }}</label
      >
      <button
        :aria-label="t('preview.nextPage')"
        :title="t('preview.nextPage')"
        :disabled="current >= pages"
        @click="jump(current + 1)"
      >
        <UiIcon name="chevron-right" :size="16" />
      </button>
      <select v-model="zoom" :aria-label="t('preview.zoom')">
        <option value="page-width">{{ t('preview.width') }}</option>
        <option value="page-fit">{{ t('preview.fit') }}</option>
        <option v-for="n in [50, 75, 100, 125, 150, 200, 300]" :key="n" :value="String(n / 100)">
          {{ n }}%
        </option>
      </select>
      <input
        type="search"
        v-model="query"
        maxlength="256"
        :placeholder="t('preview.findPdf')"
        :aria-label="t('preview.findPdf')"
        @keydown.enter.prevent="find(true, $event.shiftKey)"
        @keydown.esc="query = escapeSearch($event, query)"
      />
      <template v-if="query"
        ><span role="status">{{ matches }}</span
        ><button
          :aria-label="t('preview.findPrev')"
          :title="t('preview.findPrev')"
          @click="find(true, true)"
        >
          <UiIcon name="chevron-up" :size="16" /></button
        ><button
          :aria-label="t('preview.findNext')"
          :title="t('preview.findNext')"
          @click="find(true)"
        >
          <UiIcon name="chevron-down" :size="16" /></button
      ></template>
      <template #more
        ><button :aria-pressed="panel === 'thumbs'" @click="toggle('thumbs')">
          {{ t('preview.thumbs') }}
        </button>
        <button
          v-if="outline.length"
          :aria-pressed="panel === 'outline'"
          @click="toggle('outline')"
        >
          {{ t('preview.outline') }}
        </button>
        <button :aria-pressed="single" @click="single = !single">
          {{ t(single ? 'preview.continuous' : 'preview.single') }}
        </button>
        <button v-if="canPrint" :aria-pressed="panel === 'print'" @click="toggle('print')">
          {{ t('preview.print') }}
        </button>
      </template></PreviewToolbar
    >
    <p v-else-if="!message" role="status">{{ t('preview.loading') }}</p>
    <p v-if="message" role="status">{{ message }}</p>
    <form v-if="panel === 'print'" class="range" @submit.prevent="print">
      <label
        >{{ t('preview.range') }}
        <input type="number" min="1" :max="pages" v-model="first" required
      /></label>
      <label
        >–
        <input
          type="number"
          :aria-label="t('preview.lastPage')"
          :min="first"
          :max="Math.min(pages, first + 31)"
          v-model="last"
          required
      /></label>
      <button class="meowv-os-secondary-button" :disabled="printing">
        {{ t(printing ? 'preview.loading' : 'preview.print') }}
      </button>
    </form>
    <div class="body">
      <nav
        v-if="panel === 'thumbs'"
        ref="thumbs"
        :aria-label="t('preview.thumbs')"
        class="thumbs desktop-scrollbar"
      >
        <button v-if="start > 1" @click="start -= 8">{{ t('preview.prevGroup') }}</button>
        <button
          v-for="n in Math.min(8, pages - start + 1)"
          :key="start + n"
          :aria-current="current === start + n - 1 ? 'page' : undefined"
          @click="
            jump(start + n - 1);
            finishNavigation($event);
          "
        >
          <canvas />{{ start + n - 1 }}
        </button>
        <button v-if="start + 8 <= pages" @click="start += 8">{{ t('preview.nextGroup') }}</button>
      </nav>
      <nav
        v-else-if="panel === 'outline'"
        :aria-label="t('preview.outline')"
        class="outline desktop-scrollbar"
      >
        <button
          v-for="(item, i) in outline"
          :key="i"
          :style="{ paddingInlineStart: 8 + Math.min(6, item.depth) * 10 + 'px' }"
          :disabled="!item.dest"
          @click="
            item.dest && links?.goToDestination(item.dest);
            finishNavigation($event);
          "
        >
          {{ item.title }}
        </button>
      </nav>
      <div class="paper">
        <div
          ref="container"
          class="pdf-scroll desktop-scrollbar"
          @keydown="pageKey"
          tabindex="0"
          :aria-label="file.name"
        >
          <div class="pdfViewer"></div>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.pdf {
  display: flex;
  flex-direction: column;
  height: 100%;
  font-size: var(--text-control-size);
  overflow: auto;
}
.body {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 120px;
}
.paper {
  flex: 1;
  position: relative;
  min-width: 0;
  background: var(--meowv-os-tile);
}
.pdf-scroll {
  position: absolute;
  inset: 0;
  overflow: auto;
  user-select: text;
  color-scheme: light;
}
nav {
  overflow: auto;
  width: min(38%, 220px);
  padding: 6px;
}
nav button {
  width: 100%;
  padding: 6px;
  border-radius: 8px;
  overflow-wrap: anywhere;
  text-align: start;
}
nav button:hover,
nav button[aria-current] {
  background: var(--meowv-os-selected);
}
.thumbs {
  width: min(30%, 128px);
}
.thumbs button {
  text-align: center;
}
.thumbs canvas {
  width: 100%;
  height: auto;
  margin-bottom: 4px;
}
input {
  padding: 4px 6px;
  border-radius: 6px;
  background: var(--meowv-os-hover);
  max-width: 10em;
}
input[type='number'] {
  width: 5em;
}
.password,
.range,
p {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px;
}
.password {
  margin-block: auto;
}
@container (max-width:780px) {
  .body nav {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 1;
    background: var(--surface);
    box-shadow: var(--glass-shadow);
  }
}
</style>
<style>
.preview-print {
  display: none;
}
@media print {
  body:has(> .preview-print) > :not(.preview-print) {
    display: none !important;
  }
  body:has(> .preview-print),
  html:has(.preview-print) {
    height: auto !important;
    overflow: visible !important;
  }
  .preview-print {
    display: block;
  }
  .preview-print canvas {
    display: block;
    width: 100%;
    height: 98vh;
    object-fit: contain;
    break-after: page;
  }
  .preview-print canvas:last-child {
    break-after: auto;
  }
}
@container (max-width:780px) {
  .body nav {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 1;
    background: var(--surface);
    box-shadow: var(--glass-shadow);
  }
}
</style>
