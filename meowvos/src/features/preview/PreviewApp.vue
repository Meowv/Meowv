<script setup lang="ts">
import { useSidebarPresence } from '@/shared/ui/desktop-window/sidebarPresence';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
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
import { markupSourceExtensions } from '@/domain/fileFormats';
import { renderers } from './renderers';
import PreviewHome from './home/PreviewHome.vue';
import FileBadge from './shared/FileBadge.vue';
import { displayName, fileSize } from './shared/presentation';
import FileInfo from './shared/FileInfo.vue';

import { usePreviewSession } from './usePreviewSession';

const props = defineProps<{
  edit?: (
    file: File,
    target: 'image' | 'pdf' | 'json' | 'encoding-converter' | 'text-json-diff',
  ) => void;
  files: PreviewWindowFiles;
  isForeground: () => boolean;
}>();
const {
  files: batch,
  source,
  currentIndex,
  archive,
  archiveFormat,
  member,
  openMember,
  backToArchive,
  selectedId,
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
  encodingError,
  canReadNext,
  nextText,
  loadSegments,
  selectSegment,
  changeEncoding,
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
  if (member.value || thumbnails.value.has(entry.id)) return;
  const thumb = document.createElement('canvas');
  const ratio = Math.min(1, 96 / Math.max(canvas.width, canvas.height));
  thumb.width = Math.max(1, Math.round(canvas.width * ratio));
  thumb.height = Math.max(1, Math.round(canvas.height * ratio));
  const context = thumb.getContext('2d');
  if (!context) return;
  context.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  thumbnails.value.set(entry.id, thumb.toDataURL());
}
function imageReady(entry: PreviewSource, canvas?: HTMLCanvasElement) {
  if (canvas) rememberImage(entry, canvas);
  else markReady(entry);
}
function home() {
  if (member.value) return backToArchive();
  closeBatchFiles();
  previousFocus = null;
  void nextTick(() => root.value?.querySelector<HTMLElement>('.home')?.focus());
}
const suspended = ref<'batch' | 'info'>();
const batchPanel = ref<HTMLElement>();
const infoVisible = ref(false);
const batchVisible = ref(false);
const sidebarMounted = useSidebarPresence(batchVisible, batchPanel);
const infoPanel = ref<HTMLElement>();
const infoMounted = useSidebarPresence(infoVisible, infoPanel);
const width = ref(0);
const rem = ref(16);
const toolbarHeight = ref(0);
const panelWidth = computed(() =>
  Math.max(11 * rem.value, Math.min(width.value / 4, 16 * rem.value)),
);
const minimum = computed(() =>
  view.value?.kind === 'special' || view.value?.kind === 'pdf' || view.value?.kind === 'archive'
    ? 560
    : 480,
);
const narrow = computed(() => width.value - panelWidth.value < minimum.value);
const lastPanel = ref<'info' | 'batch'>('info');
const floating = computed(() => {
  if (!infoVisible.value && !batchVisible.value) return;
  if (narrow.value) return infoVisible.value ? 'info' : 'batch';
  if (infoVisible.value && batchVisible.value && width.value - 2 * panelWidth.value < minimum.value)
    return lastPanel.value;
});
// 收起时保留抽屉定位直到过渡结束，避免临时挤压正文。
function panelMode(panel: 'info' | 'batch', visible: boolean) {
  return (visible ? floating.value === panel : closing.value === panel) ? 'drawer' : 'inline';
}
const closing = ref<'info' | 'batch'>();
const dragDepth = ref(0);
function enter(event: DragEvent) {
  if (event.dataTransfer?.types.includes('Files')) dragDepth.value++;
}
function clearDrag() {
  dragDepth.value = 0;
}
function drop(event: DragEvent) {
  clearDrag();
  props.files.drop(event);
}

const area = ref<HTMLElement>();
const closeBatchButton = ref<HTMLButtonElement>();
const invalidVisual = ref<string>();
const invalidMedia = ref<string>();
const foreground = computed(() => props.isForeground());
const file = computed(() => source.value?.file);
const name = computed(() => displayName(file.value?.name));
const overlay = computed(() => !!floating.value);
const image = computed(() => (view.value?.kind === 'bitmap' ? view.value : undefined));
const imageLimit = computed(() => {
  if (!image.value) return;
  if (/\.psd$/i.test(name.value)) return t('preview.composite');
  if (/\.hei[cf]$/i.test(name.value)) return t('preview.primaryPhoto');
  if (image.value.animated && !image.value.gif)
    return t(/\.tiff?$/i.test(name.value) ? 'preview.firstTiffPage' : 'preview.firstFrame');
});
const showStatusFooter = computed(
  () =>
    !!(member.value && archive.value) ||
    batch.value.length > 1 ||
    !!imageLimit.value ||
    !!(textStatus.value && pagedText.value),
);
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
  width.value = root.value?.clientWidth ?? 0;
  rem.value = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  toolbarHeight.value = root.value?.querySelector<HTMLElement>('.preview-tools')?.offsetHeight ?? 0;
}
watch(
  [source, () => view.value?.kind, infoVisible, batchVisible],
  () => {
    void nextTick(adjust);
  },
  { flush: 'post' },
);
watch(narrow, (small) => {
  if (small && infoVisible.value && batchVisible.value) {
    suspended.value = lastPanel.value === 'info' ? 'batch' : 'info';
    if (lastPanel.value === 'info') closeBatch(false);
    else closeInfo(false);
  } else if (!small && suspended.value) {
    if (suspended.value === 'info') infoVisible.value = true;
    else if (batch.value.length > 1) batchVisible.value = true;
    suspended.value = undefined;
  }
});
function restoreFrom(id: string) {
  const target =
    titleButton(id) ??
    (previousFocus?.isConnected ? previousFocus : null) ??
    root.value?.querySelector<HTMLElement>('[data-preview-local-command="' + id + '"]');
  previousFocus = null;
  if (foreground.value) target?.focus({ preventScroll: true });
}
function closeInfo(restore = true) {
  if (floating.value === 'info') closing.value = 'info';
  infoVisible.value = false;
  if (restore) void nextTick(() => restoreFrom('view.preview-info'));
}
function closeBatch(restore = true) {
  if (floating.value === 'batch') closing.value = 'batch';
  batchVisible.value = false;
  if (restore) void nextTick(() => restoreFrom('view.preview-batch'));
}
function toggleInfo() {
  if (suspended.value === 'info') suspended.value = undefined;
  if (infoVisible.value) return closeInfo();
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (narrow.value) closeBatch(false);
  if (closing.value === 'info') closing.value = undefined;
  lastPanel.value = 'info';
  infoVisible.value = true;
  if (floating.value === 'info')
    void nextTick(() => infoPanel.value?.focus({ preventScroll: true }));
}
function toggleBatch() {
  if (suspended.value === 'batch') suspended.value = undefined;
  if (batchVisible.value) return closeBatch();
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (narrow.value) closeInfo(false);
  if (closing.value === 'batch') closing.value = undefined;
  lastPanel.value = 'batch';
  batchVisible.value = true;
  if (floating.value === 'batch')
    void nextTick(() =>
      (
        batchPanel.value?.querySelector<HTMLElement>('[aria-current="true"]') ??
        closeBatchButton.value
      )?.focus({ preventScroll: true }),
    );
}
function select(id: string) {
  jump(id);
  if (floating.value === 'batch') closeBatch();
}
function onKey(event: KeyboardEvent) {
  if (!foreground.value || event.defaultPrevented || event.isComposing || event.keyCode === 229)
    return;
  const key = event.key.toLowerCase();
  if (key === 'escape') clearDrag();
  if (key !== 'escape') {
    if (
      !source.value ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.repeat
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
      !path.some(
        (el) =>
          el instanceof Element &&
          el.matches('[data-window-header],.panel,.pdf,.office,.comic,nav,[role="tree"]'),
      )
    ) {
      move(key === 'arrowleft' ? -1 : 1);
    } else return;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (!isPopupEscape(event)) return;
  if (!infoVisible.value && !batchVisible.value && !member.value) return;
  event.preventDefault();
  event.stopPropagation();
  if (floating.value === 'batch') closeBatch();
  else if (infoVisible.value) closeInfo();
  else if (batchVisible.value) closeBatch();
  else backToArchive();
}
function reportVisualFailure(entry: PreviewSource) {
  if (source.value === entry) invalidVisual.value = entry.id;
}
function reportMediaFailure(entry: PreviewSource) {
  if (source.value === entry) invalidMedia.value = entry.id;
}

watch(source, (item, previous) => {
  if (!item || item.batchKey !== previous?.batchKey) suspended.value = undefined;
  invalidVisual.value = undefined;
  invalidMedia.value = undefined;
  if (batch.value.length < 2) batchVisible.value = false;
  if (!item) {
    batchVisible.value = false;
    infoVisible.value = false;
  } else if (item.batchKey !== previous?.batchKey || !item.batchKey) {
    batchVisible.value = false;
    infoVisible.value = false;
  }
});
watch(member, async (item) => {
  if (!item) return;
  await nextTick();
  if (foreground.value && item === member.value)
    root.value?.querySelector<HTMLButtonElement>('.archive-back')?.focus({ preventScroll: true });
});
watch([source, textIndex], () => {
  if (area.value) area.value.scrollTop = 0;
});
onMounted(() => {
  window.addEventListener('dragend', clearDrag);
  window.addEventListener('blur', clearDrag);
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
  window.removeEventListener('dragend', clearDrag);
  window.removeEventListener('blur', clearDrag);
  unsubscribe?.();
  observer?.disconnect();
  frame?.removeEventListener('keydown', onKey);
});

const editable = computed((): 'pdf' | 'image' | 'json' | 'encoding-converter' | undefined => {
  if (view.value?.kind === 'pdf') return 'pdf';
  if (image.value && /^image\/(jpeg|png|webp|avif|bmp|gif)$/.test(file.value?.type ?? ''))
    return 'image';
  if (view.value?.kind !== 'plain-text') return;
  const name = file.value?.name ?? '';
  if (/\.(?:jsonc?|ya?ml)$/i.test(name)) return 'json';
  const dot = name.lastIndexOf('.');
  // 仅按源码查看的标记文件没有合适的工具，不显示“在工具中打开”。
  return dot >= 0 && markupSourceExtensions.has(name.slice(dot + 1).toLowerCase())
    ? undefined
    : 'encoding-converter';
});
const inWindow = useWindowCommands(
  (): WindowCommand[] => [
    {
      id: 'file.open',
      section: 'file',
      label: t('files.pick'),
      icon: 'folder-open',
      ...(source.value ? {} : { placement: 'trailing' as const }),
      invoke: open,
    },
    ...(props.edit && editable.value
      ? [
          {
            id: 'file.edit-tools',
            section: 'file',
            label: t(
              editable.value === 'pdf'
                ? 'tools.editPdf'
                : editable.value === 'image'
                  ? 'tools.editImage'
                  : 'tools.editText',
            ),
            icon:
              editable.value === 'image'
                ? ('image' as const)
                : editable.value === 'pdf'
                  ? ('pdf' as const)
                  : editable.value === 'json'
                    ? ('braces' as const)
                    : ('binary' as const),
            showLabel: true,
            placement: 'trailing',
            invoke: () => {
              if (file.value && editable.value) props.edit?.(file.value, editable.value);
            },
          } satisfies WindowCommand,
        ]
      : []),
    ...(props.edit && view.value?.kind === 'plain-text'
      ? [
          {
            id: 'file.compare-tools',
            section: 'file',
            label: t('tools.text-json-diff'),
            icon: 'columns',
            invoke: () => {
              if (file.value) props.edit?.(file.value, 'text-json-diff');
            },
          } satisfies WindowCommand,
        ]
      : []),
    ...(source.value
      ? [
          {
            id: 'view.preview-home',
            section: 'view',
            placement: 'leading',
            icon: 'chevron-left',
            label: t(member.value ? 'preview.archiveBack' : 'preview.home'),
            invoke: home,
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
    @dragenter="enter"
    @dragleave="dragDepth = Math.max(0, dragDepth - 1)"
    @drop="drop"
    @wheel.stop
  >
    <div v-if="dragDepth" role="status" class="drop-hint">
      {{ t(source ? 'preview.dropReplace' : 'preview.dropOpen') }}
    </div>
    <PreviewHome v-if="!source || !file" class="empty" :files="files" :foreground="foreground" />
    <template v-else>
      <header v-if="!inWindow" class="toolbar">
        <button
          type="button"
          class="meowv-os-secondary-button"
          data-preview-local-command="view.preview-home"
          @click="home"
        >
          {{ t(member ? 'preview.archiveBack' : 'preview.home') }}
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
      <div class="workspace" :style="{ '--preview-toolbar-height': toolbarHeight + 'px' }">
        <Transition name="sidebar-scrim">
          <button
            v-if="overlay"
            type="button"
            class="backdrop"
            tabindex="-1"
            :aria-label="t('preview.closePanel')"
            @click="floating === 'info' ? closeInfo() : closeBatch()"
          />
        </Transition>
        <aside
          v-if="sidebarMounted && batch.length > 1"
          :data-sidebar-motion="panelMode('batch', batchVisible)"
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
                :aria-current="selectedId === item.id ? 'true' : undefined"
                @click="select(item.id)"
              >
                <FileBadge
                  compact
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
          <div v-if="archive" v-show="!member" class="content desktop-scrollbar">
            <component
              :is="renderers.archive"
              :key="archive.id"
              :file="archive.file"
              :format-id="archiveFormat"
              :active="!member"
              @ready="markReady(archive)"
              @member="openMember"
            />
          </div>
          <div
            v-if="!archive || member"
            ref="area"
            class="content desktop-scrollbar"
            :data-view="view?.kind"
          >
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
              :action-label="t(member ? 'preview.archiveBack' : 'preview.reselect')"
              @action="member ? backToArchive() : open()"
            />
            <component
              v-else-if="
                view?.kind === 'special' ||
                view?.kind === 'archive' ||
                view?.kind === 'pdf' ||
                view?.kind === 'font'
              "
              :is="renderers[view.kind]"
              v-bind="
                view.kind === 'special' || view.kind === 'archive'
                  ? { formatId: view.formatId, foreground }
                  : {}
              "
              :key="source.id"
              :file="file"
              @ready="markReady(source)"
              @failed="reportVisualFailure(source)"
            />
            <component
              :is="renderers.bitmap"
              v-else-if="image"
              :key="source.id"
              :bitmap="image.bitmap"
              :svg="image.svg"
              :gif="image.gif ? file : undefined"
              :foreground="foreground"
              :width="image.width"
              :height="image.height"
              :name="name"
              @ready="imageReady(source, $event)"
              @failed="reportVisualFailure(source)"
            />
            <component
              :is="renderers.media"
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
              <component
                :is="renderers['plain-text']"
                :key="source.id"
                :name="name"
                :encoding="view.encoding"
                :encoding-error="encodingError"
                @encoding="changeEncoding"
                :load-segments="loadSegments"
                @select-segment="selectSegment"
                :current-text="currentText"
                :paged-text="pagedText"
                :text-index="textIndex"
                :text-loading="textLoading"
                :can-read-next="canReadNext"
                :complete="!!textStatus?.done && !textStatus.truncated && !textError && !pagedText"
                @previous="previousText"
                @next="nextText"
              />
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
          <footer v-if="showStatusFooter" class="status">
            <button
              v-if="member && archive"
              class="meowv-os-secondary-button archive-back"
              :aria-label="t('preview.archiveBack')"
              @click="backToArchive"
            >
              <UiIcon name="chevron-left" :size="16" /><bdi>{{
                displayName(archive.file.name)
              }}</bdi>
            </button>
            <span v-if="imageLimit">{{ imageLimit }}</span>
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
        <aside
          v-if="infoMounted"
          ref="infoPanel"
          :inert="!infoVisible || undefined"
          :data-sidebar-motion="panelMode('info', infoVisible)"
          class="panel info"
          tabindex="-1"
          :aria-label="t('preview.fileInfo')"
        >
          <header>
            <strong>{{ t('preview.fileInfo') }}</strong>
          </header>
          <FileInfo
            :encoding="view?.kind === 'plain-text' ? view.encoding : undefined"
            :name="name"
            :size="file.size"
            :mime="file.type"
            :last-modified="file.lastModified"
            :width="image?.width"
            :photo="image?.photo"
            :height="image?.height"
            :image-limit="imageLimit"
          />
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
.preview {
  position: relative;
  container: preview / size;
}
.drop-hint {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  pointer-events: none;
  background: color-mix(in srgb, var(--meowv-os-accent) 16%, var(--surface) 84%);
  opacity: 0.94;
  font-size: var(--text-body-size);
}
.workspace {
  position: relative;
  display: flex;
  flex: 1;
  overflow: hidden;
}
.workspace::after {
  content: '';
  position: absolute;
  z-index: 1;
  top: calc(var(--preview-toolbar-height, 0px) - 1px);
  inset-inline: 0;
  height: 1px;
  background: var(--meowv-os-divider);
  pointer-events: none;
}
.main {
  flex: 1 1 auto;
  container-type: inline-size;
}
.content {
  flex: 1;
  overflow: auto;
}
.content[data-view='bitmap'],
.content[data-view='pdf'],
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
  padding: var(--space-3);
  overflow: auto;
}
.panel.info:focus {
  outline: none;
}
.panel.info[data-sidebar-motion='inline'] {
  padding-top: calc(var(--preview-toolbar-height, 0px) + var(--space-3));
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
  position: relative;
  display: flex;
  align-items: center;
  background: transparent;
  gap: 8px;
  width: 100%;
  text-align: start;
  padding: 6px 8px;
  border-radius: var(--radius-control);
  min-height: 44px;
}
.file-list button[aria-current='true'] {
  background: var(--meowv-os-selected);
  font-weight: 600;
}
.file-list button[aria-current='true']::before {
  content: '';
  position: absolute;
  inset-inline-start: 2px;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 2px;
  background: var(--meowv-os-accent);
}
.panel header button {
  min-height: 26px;
  padding: 4px;
  min-width: 26px;
}
.file-list button:hover {
  background: var(--meowv-os-hover);
}
.file-summary {
  display: grid;
  gap: 3px;
  min-width: 0;
  font-size: var(--text-control-size);
}
.file-summary small {
  color: var(--text-secondary);
  font-size: var(--text-micro-size);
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
.archive-back {
  display: flex;
  align-items: center;
  max-width: 45%;
  min-width: 0;
}
.archive-back bdi {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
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
.panel[data-sidebar-motion='drawer'] {
  position: absolute;
  z-index: 2;
  inset-block: 0;
  width: min(17rem, 100%);
  background: var(--surface);
  box-shadow: var(--glass-shadow);
}
.batch[data-sidebar-motion='drawer'] {
  inset-inline-start: 0;
}
.info[data-sidebar-motion='drawer'] {
  inset-inline-end: 0;
}
@media (pointer: coarse) {
  .preview button:not(.backdrop) {
    min-height: 44px;
  }
}
.info[data-sidebar-motion='drawer'][inert] {
  transform: translateX(100%);
}
.status {
  font-variant-numeric: tabular-nums;
}
@container (max-width:560px) {
  .archive-back bdi {
    display: none;
  }
  .batch-controls {
    margin-inline: auto;
  }
}
</style>
