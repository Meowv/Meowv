<script setup lang="ts">
import PreviewToolbar from './PreviewToolbar.vue';
import { csvParseRows, tsvParseRows } from 'd3';
import { useLocalPreference } from '@/shared/composables/useLocalPreference';
import { useSidebarPresence } from '@/shared/ui/desktop-window/sidebarPresence';
import {
  defineAsyncComponent,
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import type { PreviewSource, PreviewWindowFiles } from '@/contracts/files';
import { defaultT as t } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import AppContentState from '@/shared/ui/AppContentState.vue';
import {
  useWindowCommands,
  windowCommandButton,
  type WindowCommand,
} from '@/shared/windows/commands';
import { isPopupEscape } from '@/shared/windows/popupFocus';
import { richFormat } from './richFormat';
import PreviewHome from './PreviewHome.vue';
import FileBadge from './FileBadge.vue';
import { displayName, fileSize } from './presentation';
import FileInfo from './FileInfo.vue';
import ImagePreview from './ImagePreview.vue';
import MediaPreview from './MediaPreview.vue';
import { usePreviewSession } from './usePreviewSession';

const BookPreview = defineAsyncComponent(() => import('./BookPreview.vue'));
const ArchivePreview = defineAsyncComponent(() => import('./ArchivePreview.vue'));
const RichTextPreview = defineAsyncComponent(() => import('./RichTextPreview.vue'));
const props = defineProps<{ files: PreviewWindowFiles; isForeground: () => boolean }>();
const {
  files: batch,
  source,
  currentIndex,
  view,
  receive,
  closeBatchFiles,
  jump,
  move,
  markReady,
  currentText,
  textIndex,
  textStatus,
  textLoading,
  textError,
  canReadNext,
  nextText,
  previousText,
} = usePreviewSession();

const pagedText = computed(() => textIndex.value > 0 || canReadNext.value);
const root = ref<HTMLElement>();
const thumbnails = ref(new Map<string, string>());
watch(batch, (items) => {
  const ids = new Set(items.map((item) => item.id));
  for (const id of thumbnails.value.keys()) if (!ids.has(id)) thumbnails.value.delete(id);
});
function rememberImage(entry: PreviewSource, canvas: HTMLCanvasElement) {
  if (entry !== source.value) return;
  markReady(entry);
  if (thumbnails.value.has(entry.id)) return;
  const thumb = document.createElement('canvas');
  const ratio = Math.min(1, 96 / Math.max(canvas.width, canvas.height));
  thumb.width = Math.max(1, Math.round(canvas.width * ratio));
  thumb.height = Math.max(1, Math.round(canvas.height * ratio));
  const context = thumb.getContext('2d');
  if (!context) return;
  context.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  thumbnails.value.set(entry.id, thumb.toDataURL());
}
function home() {
  closeBatchFiles();
  previousFocus = null;
  void nextTick(() => root.value?.querySelector<HTMLButtonElement>('.intro button')?.focus());
}
const batchPanel = ref<HTMLElement>();
const infoVisible = ref(false);
const batchVisible = ref(false);
const sidebarMounted = useSidebarPresence(batchVisible, batchPanel);
const narrow = ref(false);
const wrap = useLocalPreference('preview-wrap', true, (v) => typeof v === 'boolean');
const raw = ref(false);
const structured = computed(() => {
  const text = currentText.value;
  if (
    !text ||
    !textStatus.value?.done ||
    textStatus.value.truncated ||
    pagedText.value ||
    textError.value ||
    text.length > 262144
  )
    return;
  const format = richFormat(name.value);
  if (format && text.length <= 65536) return { format };
  if (/\.[ct]sv$/i.test(name.value)) {
    const rows = /\.tsv$/i.test(name.value) ? tsvParseRows(text) : csvParseRows(text);
    if (
      rows.length &&
      rows.length <= 500 &&
      rows.every((row) => row.length <= 64) &&
      rows.reduce((n, row) => n + row.length, 0) <= 6000
    )
      return { rows };
  }
  if (!/\.json$/i.test(name.value)) return;
  try {
    JSON.parse(text);
  } catch {
    return;
  }
  // 只改变字符串外的空白，避免大整数、指数和同名键被重写。
  let depth = 0,
    quoted = false,
    escape = false,
    out = '';
  for (const char of text) {
    if (quoted) {
      out += char;
      if (escape) escape = false;
      else if (char === '\\') escape = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') quoted = true;
    if (char === '{' || char === '[') {
      if (++depth > 64) return;
      out += char + '\n' + '  '.repeat(depth);
    } else if (char === '}' || char === ']') out += '\n' + '  '.repeat(--depth) + char;
    else if (char === ',') out += ',\n' + '  '.repeat(depth);
    else if (char === ':') out += ': ';
    else if (!/\s/.test(char)) out += char;
    if (out.length > 1024 * 1024) return;
  }
  return { json: out };
});
const area = ref<HTMLElement>();
const closeBatchButton = ref<HTMLButtonElement>();
const closeInfoButton = ref<HTMLButtonElement>();
const invalidVisual = ref<string>();
const invalidMedia = ref<string>();
const busyOpening = ref(false);
const foreground = computed(() => props.isForeground());
const file = computed(() => source.value?.file);
const name = computed(() => displayName(file.value?.name));
const overlay = computed(() => narrow.value && (infoVisible.value || batchVisible.value));
const image = computed(() => (view.value?.kind === 'bitmap' ? view.value : undefined));
const media = computed(() => (view.value?.kind === 'media' ? view.value : undefined));
const needsInfo = computed(() => view.value?.kind === 'info');
const failedMessage = computed(() => {
  if (view.value?.kind === 'error') return t('preview.' + view.value.reason);
  if (
    source.value &&
    (invalidVisual.value === source.value.id || invalidMedia.value === source.value.id)
  )
    return t('preview.decode-failed');
  return undefined;
});
const reason = computed(() =>
  view.value?.kind === 'info' ? t('preview.' + view.value.reason) : '',
);

function open() {
  return props.files.pick();
}

let observer: ResizeObserver | undefined;
let unsubscribe: (() => void) | undefined;
let frame: HTMLElement | null = null;
let previousFocus: HTMLElement | null = null;
function titleButton(id: string) {
  return windowCommandButton(root.value, id);
}
function adjust() {
  narrow.value = !!root.value && root.value.clientWidth < 640;
  if (!narrow.value) previousFocus = null;
  else if (infoVisible.value && batchVisible.value) closeBatch(false);
}
function restoreFrom(id: string) {
  const target =
    titleButton(id) ??
    (previousFocus?.isConnected ? previousFocus : null) ??
    root.value?.querySelector<HTMLElement>('[data-preview-local-command="' + id + '"]');
  previousFocus = null;
  if (foreground.value) target?.focus({ preventScroll: true });
}
function closeInfo(restore = true) {
  infoVisible.value = false;
  if (restore) void nextTick(() => restoreFrom('view.preview-info'));
}
function closeBatch(restore = true) {
  batchVisible.value = false;
  if (restore) void nextTick(() => restoreFrom('view.preview-batch'));
}
function toggleInfo() {
  if (infoVisible.value) return closeInfo();
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (narrow.value) closeBatch(false);
  infoVisible.value = true;
  if (narrow.value) void nextTick(() => closeInfoButton.value?.focus({ preventScroll: true }));
}
function toggleBatch() {
  if (batchVisible.value) return closeBatch();
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (narrow.value) closeInfo(false);
  batchVisible.value = true;
  if (narrow.value)
    void nextTick(() =>
      (
        batchPanel.value?.querySelector<HTMLElement>('[aria-current="true"]') ??
        closeBatchButton.value
      )?.focus({ preventScroll: true }),
    );
}
function select(id: string) {
  jump(id);
  if (narrow.value) closeBatch();
}
function onKey(event: KeyboardEvent) {
  if (!foreground.value || event.defaultPrevented || event.isComposing || event.keyCode === 229)
    return;
  const key = event.key.toLowerCase();
  if (key !== 'escape') {
    if (
      !source.value ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.repeat ||
      busyOpening.value
    )
      return;
    const path = event.composedPath();
    if (
      path.some(
        (el) =>
          el instanceof Element &&
          el.matches(
            'input,textarea,select,[contenteditable],video,audio,[role="slider"],[role="menu"]',
          ),
      )
    )
      return;
    if (key === 'i') toggleInfo();
    else if (key === 'b' && batch.value.length > 1) toggleBatch();
    else if (
      (key === 'arrowleft' || key === 'arrowright') &&
      batch.value.length > 1 &&
      !overlay.value &&
      window.getSelection()?.isCollapsed &&
      !path.some((el) => el instanceof Element && el.matches('[data-window-header],.panel'))
    ) {
      move(key === 'arrowleft' ? -1 : 1);
    } else return;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (!isPopupEscape(event)) return;
  if (!infoVisible.value && !batchVisible.value) return;
  event.preventDefault();
  event.stopPropagation();
  if (infoVisible.value) closeInfo();
  else closeBatch();
}
async function openDedicated(entry: PreviewSource) {
  if (
    busyOpening.value ||
    entry.signal.aborted ||
    source.value !== entry ||
    !foreground.value ||
    !entry.dedicated
  )
    return;
  busyOpening.value = true;
  try {
    await entry.dedicated.open(
      () => source.value === entry && foreground.value && !entry.signal.aborted,
    );
  } finally {
    if (source.value === entry) busyOpening.value = false;
  }
}
function reportVisualFailure(entry: PreviewSource) {
  if (source.value === entry) invalidVisual.value = entry.id;
}
function reportMediaFailure(entry: PreviewSource) {
  if (source.value === entry) invalidMedia.value = entry.id;
}

watch(source, (item, previous) => {
  raw.value = false;
  invalidVisual.value = undefined;
  invalidMedia.value = undefined;
  busyOpening.value = false;
  if (batch.value.length < 2) batchVisible.value = false;
  if (!item) {
    batchVisible.value = false;
    infoVisible.value = false;
  } else if (item.batchKey !== previous?.batchKey || !item.batchKey) {
    batchVisible.value = false;
    infoVisible.value = false;
  }
});
watch([source, textIndex], () => {
  if (area.value) area.value.scrollTop = 0;
});
onMounted(() => {
  unsubscribe = props.files.receive(receive);
  frame = root.value?.closest('[data-window-frame]') ?? root.value ?? null;
  frame?.addEventListener('keydown', onKey);
  if (root.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(adjust);
    observer.observe(root.value);
  }
  adjust();
});
onBeforeUnmount(() => {
  unsubscribe?.();
  observer?.disconnect();
  frame?.removeEventListener('keydown', onKey);
});

const inWindow = useWindowCommands(
  (): WindowCommand[] => [
    {
      id: 'file.open',
      section: 'file',
      label: t('preview.openLocal'),
      icon: 'folder',
      placement: 'trailing',
      invoke: open,
    },
    ...(source.value
      ? [
          {
            id: 'view.preview-home',
            section: 'view',
            placement: 'leading',
            icon: 'chevron-left',
            label: t('preview.home'),
            invoke: home,
          } satisfies WindowCommand,
        ]
      : []),
    ...(source.value?.dedicated
      ? [
          {
            id: 'file.preview-dedicated',
            section: 'file',
            label: t('preview.openWith', { app: source.value.dedicated.label }),
            icon: 'apps',
            invoke: () => {
              if (source.value) void openDedicated(source.value);
            },
          } satisfies WindowCommand,
        ]
      : []),
    ...(batch.value.length > 1
      ? [
          {
            id: 'view.preview-batch',
            section: 'view',
            icon: 'layout-sidebar',
            placement: 'leading',
            label: t(batchVisible.value ? 'preview.hideBatch' : 'preview.showBatch'),
            expanded: batchVisible.value,
            invoke: toggleBatch,
          } satisfies WindowCommand,
        ]
      : []),
    ...(source.value
      ? [
          {
            id: 'view.preview-info',
            section: 'view',
            icon: 'info',
            placement: 'trailing',
            label: t(infoVisible.value ? 'preview.hideInfo' : 'preview.fileInfo'),
            expanded: infoVisible.value,
            invoke: toggleInfo,
          } satisfies WindowCommand,
        ]
      : []),
  ],
  () => source.value?.id,
  () => (file.value ? name.value : undefined),
);
</script>

<template>
  <section
    ref="root"
    class="preview"
    :aria-keyshortcuts="source ? (batch.length > 1 ? 'I B' : 'I') : undefined"
    :data-compact="narrow"
    @dragover="files.drop"
    @drop="files.drop"
    @wheel.stop
  >
    <PreviewHome v-if="!source || !file" class="empty" :files="files" :foreground="foreground" />
    <template v-else>
      <header v-if="!inWindow" class="toolbar">
        <button
          type="button"
          class="meowv-os-secondary-button"
          data-preview-local-command="view.preview-home"
          @click="home"
        >
          {{ t('preview.home') }}
        </button>
        <button
          v-if="batch.length > 1"
          type="button"
          class="meowv-os-secondary-button"
          data-preview-local-command="view.preview-batch"
          :aria-expanded="batchVisible"
          @click="toggleBatch"
        >
          {{ t('preview.batch') }}
        </button>
        <button
          type="button"
          class="meowv-os-secondary-button"
          data-preview-local-command="view.preview-info"
          :aria-expanded="infoVisible"
          @click="toggleInfo"
        >
          {{ t('preview.fileInfo') }}
        </button>
      </header>
      <div class="workspace">
        <Transition name="sidebar-scrim">
          <button
            v-if="overlay"
            type="button"
            class="backdrop"
            tabindex="-1"
            :aria-label="t('preview.closePanel')"
            @click="infoVisible ? closeInfo() : closeBatch()"
          />
        </Transition>
        <aside
          v-if="sidebarMounted && batch.length > 1"
          :data-sidebar-motion="narrow ? 'drawer' : 'inline'"
          :inert="!batchVisible || undefined"
          ref="batchPanel"
          class="panel batch"
          :aria-label="t('preview.batch')"
        >
          <header>
            <strong>{{ t('preview.count', { count: batch.length }) }}</strong>
            <button
              ref="closeBatchButton"
              :aria-label="t('preview.hideBatch')"
              type="button"
              class="meowv-os-secondary-button"
              @click="closeBatch()"
            >
              <UiIcon name="close" :size="16" />
            </button>
          </header>
          <ol class="file-list desktop-scrollbar">
            <li v-for="item in batch" :key="item.id">
              <button
                type="button"
                :aria-current="source.id === item.id ? 'true' : undefined"
                @click="select(item.id)"
              >
                <FileBadge
                  :name="displayName(item.file.name)"
                  :thumbnail="thumbnails.get(item.id)"
                />
                <span class="file-summary"
                  ><bdi>{{ displayName(item.file.name) }}</bdi
                  ><small>{{ fileSize(item.file.size) }}</small></span
                >
              </button>
            </li>
          </ol>
        </aside>
        <div class="main" :inert="overlay ? true : undefined">
          <div ref="area" class="content desktop-scrollbar" :data-view="view?.kind">
            <AppContentState
              v-if="view?.kind === 'loading'"
              class="fill"
              kind="loading"
              :label="t('preview.loading')"
            />
            <AppContentState
              v-else-if="failedMessage"
              class="fill"
              kind="error"
              :label="failedMessage"
              :detail="t('preview.tryAnother')"
              :action-label="t('preview.reselect')"
              @action="open"
            />
            <component
              v-else-if="view?.kind === 'book' || view?.kind === 'archive'"
              :is="view.kind === 'book' ? BookPreview : ArchivePreview"
              :key="source.id"
              :file="file"
              @ready="markReady(source)"
              @failed="reportVisualFailure(source)"
            />
            <ImagePreview
              v-else-if="image"
              :key="source.id"
              :bitmap="image.bitmap"
              :gif="image.gif ? file : undefined"
              :foreground="foreground"
              :width="image.width"
              :height="image.height"
              :name="name"
              @ready="rememberImage(source, $event)"
              @failed="reportVisualFailure(source)"
            />
            <MediaPreview
              v-else-if="media"
              :key="source.id"
              :file="file"
              :kind="media.media"
              :mime="media.mime"
              :foreground="foreground"
              :name="name"
              @ready="markReady(source)"
              @failed="reportMediaFailure(source)"
            />
            <template v-else-if="view?.kind === 'plain-text'">
              <PreviewToolbar class="text-tools">
                <button v-if="structured" class="meowv-os-secondary-button" @click="raw = !raw">
                  {{
                    t(
                      raw
                        ? structured.format
                          ? 'preview.render'
                          : structured.rows
                            ? 'preview.table'
                            : 'preview.pretty'
                        : 'preview.raw',
                    )
                  }}
                </button>
                <button
                  v-if="raw || (!structured?.rows && !structured?.format)"
                  type="button"
                  class="meowv-os-secondary-button"
                  :aria-pressed="wrap"
                  @click="wrap = !wrap"
                >
                  {{ t('preview.wrap') }}
                </button>
                <button
                  type="button"
                  class="meowv-os-secondary-button"
                  v-if="pagedText"
                  :disabled="textIndex < 1"
                  @click="previousText"
                >
                  {{ t('preview.previousText') }}
                </button>
                <button
                  type="button"
                  class="meowv-os-secondary-button"
                  v-if="pagedText"
                  :disabled="!canReadNext || textLoading"
                  @click="nextText"
                >
                  {{ t('preview.nextText') }}
                </button>
              </PreviewToolbar>
              <RichTextPreview
                v-if="structured?.format && !raw"
                :key="source.id"
                :format="structured.format"
                :text="currentText"
              />
              <table
                v-else-if="structured?.rows && !raw"
                class="csv"
                :aria-label="name"
                tabindex="0"
              >
                <tbody>
                  <tr v-for="(row, i) in structured.rows" :key="i">
                    <th scope="row">{{ i + 1 }}</th>
                    <td v-for="(cell, j) in row" :key="j">{{ cell }}</td>
                  </tr>
                </tbody>
              </table>
              <pre v-else class="plain-text" tabindex="0" :aria-label="name" :data-wrap="wrap">{{
                (!raw && structured?.json) || currentText
              }}</pre>
              <AppContentState
                v-if="textError"
                kind="error"
                layout="inline"
                :label="t('preview.read-failed')"
              />
              <p v-if="textStatus?.truncated" class="status">{{ t('preview.textTruncated') }}</p>
            </template>
            <div v-else-if="needsInfo" class="empty info-only">
              <AppContentState kind="empty" :label="t('preview.infoOnly')" :detail="reason" />
              <FileInfo
                :name="name"
                :size="file.size"
                :mime="file.type"
                :last-modified="file.lastModified"
              />
            </div>
          </div>
          <footer class="status">
            <button
              v-if="source.dedicated"
              type="button"
              class="meowv-os-secondary-button"
              :disabled="busyOpening"
              @click="openDedicated(source)"
            >
              {{ t('preview.openWith', { app: source.dedicated.label }) }}
            </button>
            <span>{{ t('preview.localReadOnly') }} · {{ fileSize(file.size) }}</span>
            <span v-if="image">{{
              t('preview.pixels', { width: image.width, height: image.height })
            }}</span>
            <span v-if="image?.animated && !image.gif">{{ t('preview.firstFrame') }}</span>
            <span v-if="textStatus && pagedText" role="status">{{
              t('preview.textSegment', { index: textIndex + 1 })
            }}</span>
            <nav
              v-if="batch.length > 1"
              class="batch-controls"
              aria-keyshortcuts="ArrowLeft ArrowRight"
              :aria-label="t('preview.batch')"
            >
              <button
                type="button"
                class="meowv-os-secondary-button"
                :disabled="currentIndex < 1"
                @click="move(-1)"
              >
                {{ t('preview.previous') }}
              </button>
              <span role="status" aria-atomic="true"
                ><span class="sr-only">{{ name }}，</span>{{ currentIndex + 1 }} /
                {{ batch.length }}</span
              >
              <button
                type="button"
                class="meowv-os-secondary-button"
                :disabled="currentIndex + 1 >= batch.length"
                @click="move(1)"
              >
                {{ t('preview.next') }}
              </button>
            </nav>
          </footer>
        </div>
        <aside v-if="infoVisible" class="panel info" :aria-label="t('preview.fileInfo')">
          <header>
            <strong>{{ t('preview.fileInfo') }}</strong>
            <button
              ref="closeInfoButton"
              :aria-label="t('preview.hideInfo')"
              class="meowv-os-secondary-button"
              type="button"
              @click="closeInfo()"
            >
              <UiIcon name="close" :size="16" />
            </button>
          </header>
          <FileBadge class="inspector-icon" :name="name" :thumbnail="thumbnails.get(source.id)" />
          <FileInfo
            :encoding="view?.kind === 'plain-text' ? view.encoding : undefined"
            :name="name"
            :size="file.size"
            :mime="file.type"
            :last-modified="file.lastModified"
            :width="image?.width"
            :photo="image?.photo"
            :height="image?.height"
            :animated="image?.animated && !image.gif"
          />
          <button
            v-if="source.dedicated"
            type="button"
            class="meowv-os-secondary-button"
            :disabled="busyOpening"
            @click="openDedicated(source)"
          >
            {{ t('preview.openWith', { app: source.dedicated.label }) }}
          </button>
        </aside>
      </div>
    </template>
  </section>
</template>

<style scoped>
.preview,
.workspace,
.main,
.content {
  min-height: 0;
  min-width: 0;
}
.preview,
.main {
  display: flex;
  flex-direction: column;
  height: 100%;
  color: var(--text);
}
.workspace {
  position: relative;
  display: flex;
  flex: 1;
  overflow: hidden;
}
.main {
  flex: 1 1 auto;
}
.content {
  flex: 1;
  overflow: auto;
}
.content[data-view='bitmap'],
.content[data-view='media'] {
  overflow: hidden;
}
.content:has(> .fill) {
  overflow: auto;
}
.fill,
.empty {
  flex: 1;
  min-height: 100%;
}
.info-only {
  display: grid;
  align-content: safe center;
  justify-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
}
.panel {
  --panel-width: clamp(11rem, 25%, 16rem);
  width: var(--panel-width);
  flex: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  background: var(--meowv-os-tile);
  padding: var(--space-3);
  overflow: auto;
}
.panel header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.file-list {
  overflow: auto;
  min-height: 0;
  padding: 0;
  margin: 0;
  list-style: none;
}
.file-list button {
  display: flex;
  align-items: center;
  background: transparent;
  gap: var(--space-2);
  width: 100%;
  text-align: start;
  padding: var(--space-2);
  border-radius: var(--radius-control);
  min-height: 32px;
}
.file-list button[aria-current='true'] {
  background: var(--meowv-os-selected);
  font-weight: 600;
}
.panel header button {
  min-height: 26px;
  padding: 4px;
  min-width: 26px;
}
.batch {
  border-inline-end: 1px solid var(--meowv-os-divider);
}
.info {
  border-inline-start: 1px solid var(--meowv-os-divider);
}
.inspector-icon {
  align-self: center;
  width: 68px;
  height: 78px;
  margin: 8px 0;
}
.file-list button:hover {
  background: var(--meowv-os-hover);
}
.file-summary {
  display: grid;
  gap: 3px;
  min-width: 0;
  font-size: 13px;
}
.file-summary small {
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 400;
}
.file-list bdi {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: var(--space-2);
}
.text-tools {
  position: sticky;
  inset-block-start: 0;
}
.content[data-view='plain-text'] {
  background: var(--surface);
}

.csv {
  border-collapse: collapse;
  user-select: text;
  font-size: var(--text-body-size);
  font-variant-numeric: tabular-nums;
}
.csv td,
.csv th {
  padding: 6px 12px;
  border: 1px solid var(--meowv-os-divider);
  white-space: pre-wrap;
  min-width: 5ch;
  max-width: 48ch;
  overflow-wrap: anywhere;
}
.csv th {
  background: var(--meowv-os-tile);
  color: var(--text-muted);
}
.plain-text:focus-visible {
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: -2px;
}
.plain-text {
  line-height: 1.8;
  margin: 0;
  padding: clamp(16px, 3cqi, 32px);
  font-family: var(--font-mono);
  font-size: 14px;
  user-select: text;
  white-space: pre;
}
.plain-text[data-wrap='true'] {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.status {
  border-top: 1px solid var(--meowv-os-divider);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  color: var(--text-secondary);
  font-size: var(--text-caption-size, 12px);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.status button {
  min-height: 30px;
  padding: 4px 9px;
  border-radius: 8px;
}
.batch-controls {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
.backdrop {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: var(--meowv-os-scrim, rgb(0 0 0 / 0.35));
}
.preview[data-compact='true'] .panel {
  position: absolute;
  z-index: 2;
  inset-block: 0;
  width: min(17rem, 100%);
  background: var(--surface);
  box-shadow: var(--glass-shadow);
}
.preview[data-compact='true'] .batch {
  inset-inline-start: 0;
}
.preview[data-compact='true'] .info {
  inset-inline-end: 0;
}
@media (pointer: coarse) {
  .preview button:not(.backdrop) {
    min-height: 44px;
  }
}
</style>
