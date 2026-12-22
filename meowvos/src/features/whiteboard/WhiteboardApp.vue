<script setup lang="ts">
import { defaultT } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { computed, ref, watch, shallowRef, onBeforeUnmount } from 'vue';
import { useDocuments, warn, type EditorProps } from '@/shared/documents/useDocuments';
import { documentStore, type LocalDocument } from '@/core/files/documentStore';
import { useAppearance } from '@/shared/documents/useAppearance';
import { download } from '@/shared/documents/export';
import DocumentWindow from '@/shared/documents/DocumentWindow.vue';
import type { EditorFileAction } from '@/shared/documents/editorMenu';
import { emptyScene, normalizeLocalImage, readScene } from './scene';
import type { BoardRuntime } from './editor';

const props = defineProps<EditorProps & { isForeground?: () => boolean }>();
const asBlob = async (scene: string) =>
  new Blob([scene], { type: 'application/vnd.excalidraw+json' });
const runtime = shallowRef<BoardRuntime>();
const docs = useDocuments(props, 'whiteboard', 'excalidraw', readScene, asBlob, 0, undefined, () =>
  runtime.value?.flush(),
);
const { active, current, scope } = docs;
const libraryStore = scope ? documentStore<string>(scope, 'whiteboard-library') : null;
let library: LocalDocument<string> = {
  id: 'library',
  title: defaultT('whiteboard.library'),
  revision: '',
  createdAt: Date.now(),
  updatedAt: Date.now(),
  content: '',
};
let writes = Promise.resolve(libraryStore?.read('library'))
  .then((doc) => {
    if (doc) library = doc;
  })
  .catch(() => warn(defaultT('whiteboard.readError')));
const theme = useAppearance(),
  libraryPicker = ref<HTMLInputElement>(),
  imagePicker = ref<HTMLInputElement>(),
  canvas = ref<HTMLElement>();
const loading = ref(true),
  loadFailed = ref(false),
  loadAttempt = ref(0),
  problem = ref(''),
  invalid = docs.blocked;
let generation = 0;
function dispose() {
  generation++;
  invalid.value = false;
  const board = runtime.value;
  runtime.value = undefined;
  if (board) queueMicrotask(() => board.dispose());
  loading.value = true;
  loadFailed.value = false;
  problem.value = '';
}
// 无法保存的操作需要留在画布中供用户撤销，最小化时不可丢弃。
const mounted = computed(() => !!current.value && (active.value || invalid.value));
const isForeground = () =>
  props.visible &&
  !document.hidden &&
  (props.isForeground?.() ?? true) &&
  !canvas.value?.closest('[inert]');
watch([mounted, docs.activation, loadAttempt], dispose, { flush: 'sync' });
watch(
  canvas,
  (host) => {
    if (host && mounted.value) void load(host);
  },
  { flush: 'post' },
);
onBeforeUnmount(dispose);
watch(isForeground, (foreground) => {
  if (!foreground) runtime.value?.releaseInput();
});
watch(theme, (t) => runtime.value?.theme(t));
watch(
  runtime,
  (board, _, cleanup) => {
    const host = canvas.value;
    if (!board || !host) return;
    const frame = host.closest('[data-window-frame]');
    let requested = 0;
    const refresh = () => {
      if (!requested)
        requested = requestAnimationFrame(() => {
          requested = 0;
          if (runtime.value === board && host.isConnected) board.refresh();
        });
    };
    const size = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(refresh);
    size?.observe(host);
    // 单纯移动窗口不会触发 ResizeObserver，但绘图和菜单仍需要更新画布坐标。
    const placement = frame ? new MutationObserver(refresh) : undefined;
    if (frame) {
      placement?.observe(frame, { attributes: true, attributeFilter: ['style', 'class'] });
      frame.addEventListener('transitionend', refresh);
      frame.addEventListener('animationend', refresh);
    }
    cleanup(() => {
      size?.disconnect();
      placement?.disconnect();
      frame?.removeEventListener('transitionend', refresh);
      frame?.removeEventListener('animationend', refresh);
      cancelAnimationFrame(requested);
    });
  },
  { flush: 'sync' },
);

const saveKeys = docs.keys;
docs.keys = (event) => {
  if (!isForeground() || event.isComposing || event.keyCode === 229) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
    event.preventDefault();
    event.stopPropagation();
    if (!docs.busy.value) void props.files.pick();
  } else saveKeys(event);
};
function routeCanvasFiles(event: DragEvent) {
  if (!event.dataTransfer?.types.includes('Files')) return;
  if (active.value) props.files.drop(event);
  // 本地文件只经文件中心进入，不让第三方画布直接导入未经检查的文件。
  event.preventDefault();
  event.stopPropagation();
}
const close = props.files.canClose!;
props.files.canClose = async () => {
  await writes;
  return await close();
};
async function load(host: HTMLElement) {
  const mark = generation;
  const live = () =>
    mark === generation && canvas.value === host && host.isConnected && mounted.value;
  const focusIfSuitable = () => {
    if (!live() || !isForeground() || !runtime.value || runtime.value.containsFocus()) return;
    const focused = host.ownerDocument.activeElement;
    if (focused === host.ownerDocument.body || focused === host.closest('[data-window-frame]'))
      runtime.value.focus();
  };
  let ready = false;
  try {
    const [{ mountWhiteboard }] = await Promise.all([import('./editor'), writes]);
    if (!live() || !current.value) return;
    const board = await mountWhiteboard(host, {
      active: live,
      isForeground: () => live() && isForeground(),
      scene: current.value.content,
      theme: theme.value,
      library: library.content,
      change(scene) {
        if (live()) {
          docs.change(scene);
          problem.value = '';
          invalid.value = false;
        }
      },
      ready() {
        if (!live()) return;
        ready = true;
        loading.value = false;
        focusIfSuitable();
      },
      warning() {
        if (live()) {
          invalid.value = true;
          problem.value = defaultT('whiteboard.invalid');
        }
      },
      libraryWarning() {
        if (live()) warn(defaultT('whiteboard.libraryError'));
      },
      updateLibrary(json) {
        if (!live() || !libraryStore || library.content === json) return;
        library.content = json;
        writes = writes
          .then(async () => {
            const info = await libraryStore.write({ ...library, content: json });
            Object.assign(library, info);
          })
          .catch(() => warn(defaultT('whiteboard.libraryError')));
      },
    });
    if (!live()) board?.dispose();
    else {
      if (!board) throw new Error();
      runtime.value = board;
      board.theme(theme.value);
      if (ready) focusIfSuitable();
    }
  } catch {
    if (live()) {
      loadFailed.value = true;
      problem.value = defaultT('whiteboard.loadError');
      loading.value = false;
    }
  }
}
async function importSelection(kind: 'library' | 'image') {
  const field = kind === 'library' ? libraryPicker.value : imagePicker.value;
  const file = field?.files?.[0];
  if (!field || !file) return;
  field.value = '';
  const board = runtime.value;
  if (!board || loading.value || (kind === 'image' && invalid.value)) return;
  try {
    if (kind === 'library') await board.importLibrary(file);
    else {
      const image = await normalizeLocalImage(file);
      if (runtime.value === board && !invalid.value) await board.importImage(image);
    }
  } catch {
    if (runtime.value === board)
      warn(defaultT(kind === 'library' ? 'whiteboard.importError' : 'whiteboard.imageImportError'));
  }
}
const FORMATS = ['excalidraw', 'json', 'png', 'svg', 'excalidrawlib'] as const;
const formatLabel = (format: string) =>
  format === 'excalidrawlib' ? defaultT('whiteboard.library') : format.toUpperCase();
const fileActions = computed<EditorFileAction[]>(() =>
  !current.value
    ? []
    : [
        {
          id: 'import-image',
          label: defaultT('whiteboard.importImage'),
          icon: 'image',
          disabled: !runtime.value || loading.value || invalid.value,
          run: () => imagePicker.value?.click(),
        },
        {
          id: 'import-library',
          label: defaultT('whiteboard.importLibrary'),
          icon: 'upload',
          disabled: !runtime.value || loading.value,
          run: () => libraryPicker.value?.click(),
        },
      ],
);
const scale = ref(1),
  selectedOnly = ref(false),
  background = ref(true);
watch(docs.activation, () => {
  selectedOnly.value = false;
});
function imageOptions() {
  return { scale: scale.value, selected: selectedOnly.value, background: background.value };
}
async function copyPng() {
  const board = runtime.value;
  if (!board || invalid.value || loading.value) return;
  try {
    board.flush();
    if (invalid.value) return;
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': board.image('png', imageOptions()) }),
    ]);
    showToast(defaultT('whiteboard.copied'));
  } catch {
    warn(defaultT('whiteboard.copyError'));
  }
}
const exportActions = computed<EditorFileAction[]>(() => [
  ...FORMATS.map((format): EditorFileAction => ({
    id: 'export-' + format,
    divider: format === 'png' || format === 'excalidrawlib',
    label: defaultT('documents.exportFormat', { format: formatLabel(format) }),
    icon: 'download',
    disabled: !runtime.value || loading.value || invalid.value,
    run: () => void output(format),
  })),
  {
    id: 'copy-png',
    label: defaultT('whiteboard.copyPng'),
    icon: 'copy',
    disabled: !runtime.value || loading.value || invalid.value,
    run: () => void copyPng(),
  },
  {
    id: 'selected',
    divider: true,
    label: defaultT('whiteboard.selection'),
    checked: selectedOnly.value,
    checkbox: true,
    run: () => {
      selectedOnly.value = !selectedOnly.value;
    },
  },
  {
    id: 'background',
    label: defaultT('whiteboard.background'),
    checked: background.value,
    checkbox: true,
    run: () => {
      background.value = !background.value;
    },
  },
  ...[1, 2, 3].map((n) => ({
    id: 'scale-' + n,
    label: defaultT('whiteboard.scale', { n }),
    checked: scale.value === n,
    run: () => {
      scale.value = n;
    },
  })),
]);
async function output(format: (typeof FORMATS)[number]) {
  runtime.value?.flush();
  const doc = current.value;
  const board = runtime.value;
  if (!doc || !format || !board || invalid.value || loading.value) return;
  try {
    if (format === 'excalidrawlib') {
      if (!library.content) throw new Error();
      download(
        new Blob([library.content], { type: 'application/json' }),
        defaultT('whiteboard.libraryFile'),
      );
    } else {
      const blob = ['excalidraw', 'json'].includes(format)
        ? await asBlob(doc.content)
        : await board.image(format, imageOptions());
      if (runtime.value !== board) return;
      download(blob, doc.title + '.' + format);
    }
    showToast(defaultT('documents.copyDownloadStarted'));
  } catch {
    if (runtime.value === board) warn(defaultT('whiteboard.exportError'));
  }
}
</script>
<template>
  <DocumentWindow
    :name="defaultT('whiteboard.title')"
    icon="whiteboard"
    :docs="docs"
    :files="files"
    :visible="visible"
    :is-foreground="props.isForeground"
    :file-actions="fileActions"
    :export-actions="exportActions"
    @create="docs.add(emptyScene, defaultT('whiteboard.untitled'))"
  >
    <template #intro>{{ defaultT('whiteboard.intro') }}</template>
    <template #auxiliary>
      <input
        hidden
        ref="libraryPicker"
        type="file"
        accept=".excalidrawlib"
        @change="importSelection('library')"
      />
      <input
        hidden
        ref="imagePicker"
        type="file"
        accept=".png,.svg,image/png,image/svg+xml"
        @change="importSelection('image')"
      />
    </template>

    <AppContentState
      v-if="problem"
      kind="error"
      layout="inline"
      :label="problem"
      :detail="loadFailed ? defaultT('documents.retryEditorHint') : undefined"
      :action-label="loadFailed ? defaultT('documents.retryEditor') : undefined"
      @action="loadAttempt++"
    />
    <AppContentState
      v-else-if="mounted && loading"
      kind="loading"
      layout="inline"
      :label="defaultT('whiteboard.loading')"
    />
    <div
      v-if="mounted"
      :key="`${docs.activation.value}:${loadAttempt}`"
      ref="canvas"
      class="whiteboard-canvas"
      role="group"
      :aria-label="defaultT('whiteboard.canvas')"
      :aria-busy="loading || undefined"
      @dragover.capture="routeCanvasFiles"
      @drop.capture="routeCanvasFiles"
    />
  </DocumentWindow>
</template>
<style scoped>
.whiteboard-canvas {
  flex: 1;
  min-height: 0;
  width: 100%;
  position: relative;
  isolation: isolate;
  overflow: hidden;
}
p {
  padding: 8px 12px;
  text-align: center;
  color: var(--text-muted);
}
</style>
