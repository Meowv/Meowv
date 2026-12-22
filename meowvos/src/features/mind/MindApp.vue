<script setup lang="ts">
import AppContentState from '@/shared/ui/AppContentState.vue';
import { defaultT } from '@/i18n';
import { computed, ref, watch, shallowRef, onBeforeUnmount, nextTick, useId } from 'vue';
import { useDocuments, warn, type EditorProps } from '@/shared/documents/useDocuments';
import { useAppearance } from '@/shared/documents/useAppearance';
import { download, canvasFile, checkPixels } from '@/shared/documents/export';
import DocumentWindow from '@/shared/documents/DocumentWindow.vue';
import EditorMenu from '@/shared/documents/EditorMenu.vue';
import type { EditorFileAction } from '@/shared/documents/editorMenu';
import type { WindowCommand } from '@/shared/windows/commands';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import MeowvOSModal from '@/shared/ui/MeowvOSModal.vue';
import { UiIcon } from '@/shared/icons';
import { useLocalPreference } from '@/shared/composables/useLocalPreference';
import SplitView from '@/shared/documents/SplitView.vue';
import {
  mapAssets,
  MAX_MIND_BYTES,
  readMind,
  writeMind,
  checkOutline,
  validateTree,
  type MapContent,
} from './documents';
import { mindToMarkdown, markdownToMind, textOutlineToMind } from './conversion';
import { DEFAULT_MIND_SETTINGS, type MindDirection, type MindThemeId } from './types';
import { MIND_THEME_OPTIONS, getTheme, getMindAccent } from './theme';
import type { VisualMindEditorAdapter } from './adapters/VisualMindEditorAdapter';
import { MarkmapAdapter } from './adapters/MarkmapAdapter';
const props = defineProps<EditorProps & { isForeground?: () => boolean }>();
const docs = useDocuments(props, 'mind', 'mind', readMind, writeMind, 0, mapAssets);
const { current, active } = docs;
const split = ref<InstanceType<typeof SplitView>>();
const nodeMenu = ref<InstanceType<typeof EditorMenu>>();
const conversion = ref<{ id: string; type: MapContent['type'] }>();
const conversionDescription = useId();
const conversionPortal = () => document.fullscreenElement ?? 'body';
const picture = ref<HTMLInputElement>();
const host = ref<HTMLElement>(),
  svg = ref<SVGSVGElement>(),
  picker = ref<HTMLInputElement>();
const theme = useAppearance(),
  visual = shallowRef<VisualMindEditorAdapter>(),
  outline = new MarkmapAdapter();
const data = computed(() => current.value?.content);
const options = computed(() => data.value?.settings ?? DEFAULT_MIND_SETTINGS);
const control = computed(() => (data.value?.type === 'visual' ? visual.value : outline));
const canUndo = ref(false),
  canRedo = ref(false);
const selected = ref(''),
  error = ref(''),
  ready = ref(false),
  loading = ref(false),
  loadFailed = ref(false),
  loadAttempt = ref(0);
const rootSelected = computed(
  () => data.value?.type === 'visual' && selected.value === data.value.visualData.nodeData.id,
);
let disposed = false;
let preparedOutline = '';
onBeforeUnmount(() => (disposed = true));
function create(md = false) {
  const settings = { ...DEFAULT_MIND_SETTINGS };
  void docs.add(
    md
      ? { type: 'markdown', markdown: defaultT('mind.sample'), settings }
      : { type: 'visual', visualData: markdownToMind('', defaultT('mind.root')), settings },
    md ? defaultT('mind.untitledOutline') : defaultT('mind.untitled'),
  );
}
const keepVisual = computed(() => active.value || docs.blocked.value);
watch(
  [keepVisual, host, docs.activation, loadAttempt],
  async (_, __, cleanup) => {
    const el = host.value,
      doc = data.value;
    if (!el || doc?.type !== 'visual' || !keepVisual.value) return;
    let stale = false;
    cleanup(() => {
      stale = true;
      visual.value?.dispose();
      visual.value = undefined;
      selected.value = '';
      ready.value = false;
    });
    ready.value = false;
    loading.value = true;
    loadFailed.value = false;
    error.value = '';
    try {
      const { VisualMindEditorAdapter } = await import('./adapters/VisualMindEditorAdapter');
      if (stale) return;
      const runtime = (visual.value = new VisualMindEditorAdapter());
      runtime.mount(
        el,
        structuredClone(validateTree(doc.visualData)),
        options.value.direction,
        getTheme(options.value.themeId, theme.value),
        {
          onHistory(undo, redo) {
            canUndo.value = undo;
            canRedo.value = redo;
          },
          onSelect: (node) => {
            selected.value = node?.id ?? '';
          },
          onChange: () => {
            if (stale || data.value?.type !== 'visual') return;
            const next = runtime.getData();
            if (next) {
              try {
                validateTree(next);
                docs.blocked.value = false;
                docs.change({ ...data.value, visualData: next });
                error.value = '';
              } catch {
                docs.blocked.value = true;
                error.value = defaultT('mind.invalidNode');
              }
            }
          },
        },
      );
      runtime.center();
      ready.value = true;
    } catch {
      if (!stale) {
        visual.value?.dispose();
        visual.value = undefined;
        selected.value = '';
        loadFailed.value = true;
        error.value = defaultT('mind.loadError');
      }
    } finally {
      if (!stale) loading.value = false;
    }
  },
  { flush: 'post' },
);
watch([theme, options], () => {
  visual.value?.setTheme(getTheme(options.value.themeId, theme.value));
  visual.value?.setDirection(options.value.direction);
});
watch(
  [
    active,
    svg,
    docs.activation,
    loadAttempt,
    () => (data.value?.type === 'markdown' ? data.value.markdown : null),
    theme,
    options,
  ],
  (_, __, cleanup) => {
    const el = svg.value,
      doc = data.value;
    if (!el || doc?.type !== 'markdown' || !active.value) return;
    let stale = false;
    const attempt = `${docs.activation.value}:${loadAttempt.value}`;
    ready.value = false;
    // 已初始化的大纲只更新预览，不因逐字重新渲染挤动源码区域。
    loading.value = preparedOutline !== attempt;
    loadFailed.value = false;
    error.value = '';
    const timer = setTimeout(async () => {
      try {
        try {
          checkOutline(doc.markdown);
        } catch {
          if (!stale) error.value = defaultT('mind.invalidOutline');
          return;
        }
        await outline.mount(el, doc.markdown, getMindAccent(doc.settings.themeId, theme.value));
        if (!stale) {
          preparedOutline = attempt;
          ready.value = true;
        }
      } catch {
        if (!stale) {
          loadFailed.value = true;
          error.value = defaultT('mind.previewLoadError');
        }
      } finally {
        if (!stale) loading.value = false;
      }
    }, 200);
    cleanup(() => {
      stale = true;
      clearTimeout(timer);
      outline.dispose();
      el.replaceChildren();
      ready.value = false;
    });
  },
  { flush: 'post' },
);
function update(settings: Partial<{ themeId: MindThemeId; direction: MindDirection }>) {
  if (data.value) docs.change({ ...data.value, settings: { ...options.value, ...settings } });
}
const conversionLabel = (type?: MapContent['type']) =>
  defaultT(type === 'visual' ? 'mind.toOutline' : 'mind.toVisual');
function requestConversion() {
  const doc = current.value;
  if (!doc || docs.blocked.value) return;
  void nextTick(() => {
    if (current.value?.id === doc.id && (props.isForeground?.() ?? true))
      conversion.value = { id: doc.id, type: doc.content.type };
  });
}
watch([docs.activation, () => props.visible], () => (conversion.value = undefined));
function convert() {
  const job = conversion.value;
  conversion.value = undefined;
  const doc = current.value;
  if (!job || !doc || job.id !== doc.id || job.type !== doc.content.type || docs.blocked.value)
    return;
  const map = doc.content;
  try {
    const settings = { ...map.settings };
    const next: MapContent =
      map.type === 'visual'
        ? { type: 'markdown', markdown: mindToMarkdown(map.visualData), settings }
        : {
            type: 'visual',
            visualData: validateTree(markdownToMind(map.markdown, doc.title)),
            settings,
          };
    void docs.add(next, defaultT('documents.copyTitle', { title: doc.title }));
  } catch {
    warn(defaultT('mind.convertError'));
  }
}
async function addPicture() {
  const el = picture.value,
    file = el?.files?.[0],
    runtime = visual.value,
    node = selected.value;
  if (!file || !el || !runtime || !node) return;
  el.value = '';
  try {
    if (file.size > 2 * 1024 ** 2 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error();
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    checkPixels(width, height);
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    if (runtime !== visual.value || node !== selected.value) return;
    const ratio = Math.min(1, 240 / width, 180 / height);
    await runtime.updateSelected({
      image: {
        url,
        width: Math.max(1, Math.round(width * ratio)),
        height: Math.max(1, Math.round(height * ratio)),
        fit: 'contain',
      },
    });
  } catch {
    warn(defaultT('mind.imageLimit'));
  }
}
async function importFile() {
  const el = picker.value,
    file = el?.files?.[0];
  if (!el || !file) return;
  el.value = '';
  await importDocument(file);
}
function dropJson(event: DragEvent) {
  if (event.defaultPrevented || !props.visible) return;
  const files = event.dataTransfer?.files;
  const file = files?.[0];
  if (files?.length !== 1 || !file || !/\.json$/i.test(file.name)) return;
  // 只处理导图窗口收到的一个 JSON，沿用专用导入，不改变全局文件关联或写回源文件。
  event.preventDefault();
  event.stopPropagation();
  void importDocument(file);
}
async function importDocument(file: File) {
  try {
    if (file.size > MAX_MIND_BYTES) return warn(defaultT('mind.importLarge'));
    const title = file.name.replace(/\.[^.]+$/, '');
    const doc: MapContent = /\.txt$/i.test(file.name)
      ? {
          type: 'visual',
          visualData: validateTree(textOutlineToMind(await file.text(), title)),
          settings: { ...DEFAULT_MIND_SETTINGS },
        }
      : await readMind(file);
    if (!disposed) await docs.add(doc, title);
  } catch {
    warn(defaultT('mind.importError'));
  }
}
const exporting = ref(false);
const needsCanvas = (format: string) => ['svg', 'png', 'jpg', 'webp'].includes(format);
const FORMATS = ['mind', 'json', 'md', 'svg', 'png', 'jpg', 'webp'] as const;
const collapsed = useLocalPreference('mind-collapse', false, (v) => typeof v === 'boolean');
function shortcuts(event: KeyboardEvent) {
  if (
    !props.visible ||
    props.isForeground?.() === false ||
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.shiftKey ||
    !(event.metaKey || event.ctrlKey) ||
    event.key.toLowerCase() !== 'o' ||
    conversion.value ||
    docs.busy.value
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  picker.value?.click();
}
const fileActions = computed<EditorFileAction[]>(() => [
  {
    id: 'toggle-tools',
    label: defaultT(collapsed.value ? 'mind.showTools' : 'mind.hideTools'),
    disabled: !current.value,
    run: () => {
      collapsed.value = !collapsed.value;
    },
  },
  {
    id: 'new-outline',
    label: defaultT('mind.createOutline'),
    icon: 'file-text',
    disabled: docs.busy.value,
    run: () => create(true),
  },
  {
    id: 'import',
    label: defaultT('mind.import'),
    icon: 'import',
    disabled: docs.busy.value,
    run: () => picker.value?.click(),
  },
]);
const exportActions = computed<EditorFileAction[]>(() =>
  FORMATS.map((format) => ({
    id: 'export-' + format,
    label: defaultT('documents.exportFormat', { format: format.toUpperCase() }),
    icon: 'download',
    disabled: exporting.value || docs.blocked.value || (needsCanvas(format) && !ready.value),
    run: () => void output(format),
  })),
);
const DIRECTIONS: MindDirection[] = ['both', 'left', 'right', 'down'];
const OUTLINE_PANES = [
  ['first', 'mind.outlineSource'],
  ['split', 'mind.outlineSplit'],
  ['second', 'mind.outlinePreview'],
] as const;
const windowView = computed<WindowCommand[]>(() => [
  {
    id: 'view.mind-fit',
    section: 'view',
    label: defaultT('documents.fit'),
    icon: 'maximize',
    enabled:
      ready.value &&
      (data.value?.type === 'visual' || (!!split.value && split.value.mode !== 'first')),
    invoke: () => control.value?.fit(),
  },
  ...DIRECTIONS.map((direction): WindowCommand => ({
    id: 'view.mind-direction-' + direction,
    section: 'view',
    label: defaultT('mind.viewLayout', { direction: defaultT('mind.' + direction) }),
    icon: 'git-branch',
    enabled: data.value?.type === 'visual',
    checked: data.value?.type === 'visual' && options.value.direction === direction,
    radio: true,
    invoke: () => chooseView('direction-' + direction),
  })),
  ...OUTLINE_PANES.map(([mode, label]): WindowCommand => ({
    id: 'view.mind-outline-' + mode,
    section: 'view',
    label: defaultT(label),
    icon: mode === 'first' ? 'file-text' : mode === 'split' ? 'layout' : 'show',
    enabled:
      data.value?.type === 'markdown' &&
      !!split.value &&
      (mode !== 'split' || !split.value.compact),
    checked: split.value?.mode === mode,
    radio: true,
    invoke: () => split.value?.setMode(mode),
  })),
]);
const viewEntries = computed<MenuEntry[]>(() => [
  ...(data.value?.type === 'visual'
    ? DIRECTIONS.map((direction) => ({
        id: 'direction-' + direction,
        label: defaultT('mind.' + direction),
        checked: options.value.direction === direction,
      }))
    : []),
  ...MIND_THEME_OPTIONS.map((theme, i) => ({
    id: 'theme-' + theme.id,
    label: theme.label,
    checked: options.value.themeId === theme.id,
    divider: i === 0 && data.value?.type === 'visual',
  })),
]);
function chooseView(id: string) {
  const direction = DIRECTIONS.find((value) => id === 'direction-' + value);
  const themeId = MIND_THEME_OPTIONS.find((item) => id === 'theme-' + item.id)?.id;
  if (direction) update({ direction });
  else if (themeId) update({ themeId });
}
const nodeEntries = computed<MenuEntry[]>(() => [
  {
    id: 'child',
    label: defaultT(rootSelected.value ? 'mind.branch' : 'mind.child'),
  },
  { id: 'sibling', label: defaultT('mind.sibling'), disabled: rootSelected.value },
  {
    id: 'image',
    divider: true,
    label: defaultT('mind.nodeImage'),
    icon: 'image',
    disabled: !ready.value || !selected.value,
  },
  {
    id: 'delete',
    label: defaultT('mind.deleteNode'),
    icon: 'delete',
    danger: true,
    disabled: !ready.value || !selected.value || rootSelected.value,
  },
]);
function nodeAction(id: string) {
  if (!ready.value || !selected.value) return;
  if (id === 'child') void visual.value?.addChild();
  else if (id === 'sibling' && !rootSelected.value) void visual.value?.addSibling();
  else if (id === 'image') picture.value?.click();
  else if (id === 'delete' && !rootSelected.value) void visual.value?.removeNode(selected.value);
}
function nodeMenuKeyboard(event: KeyboardEvent) {
  if (
    event.key !== 'F10' ||
    !event.shiftKey ||
    event.isComposing ||
    event.keyCode === 229 ||
    (event.target instanceof Element &&
      event.target.closest('input,textarea,[contenteditable],#input-box'))
  )
    return;
  if (nodeMenu.value?.openAnchored()) event.preventDefault();
}
function nodeMenuPointer(event: MouseEvent) {
  if (
    !(event.target instanceof Element) ||
    !event.target.closest('me-tpc') ||
    event.target.closest('#input-box')
  )
    return;
  void nextTick(() => nodeMenu.value?.openAnchored());
}
async function output(format: (typeof FORMATS)[number]) {
  const doc = current.value;
  if (
    !doc ||
    !format ||
    docs.blocked.value ||
    exporting.value ||
    (needsCanvas(format) && !ready.value)
  )
    return;
  const activation = docs.activation.value;
  exporting.value = true;
  const map = doc.content;
  let blob: Blob;
  try {
    if (['mind', 'json'].includes(format)) blob = await writeMind(map, doc, format);
    else if (format === 'md') {
      if (map.type === 'visual' && !confirm(defaultT('mind.confirmMarkdown'))) return;
      blob = new Blob([map.type === 'visual' ? mindToMarkdown(map.visualData) : map.markdown], {
        type: 'text/markdown',
      });
    } else {
      const target = host.value ?? svg.value?.parentElement;
      if (!target || !target.clientWidth || !ready.value) throw new Error();
      checkPixels(target.clientWidth, target.clientHeight, 2);
      const { snapdom } = await import('@zumer/snapdom');
      if (disposed || docs.activation.value !== activation || !current.value || !active.value)
        return;
      const copy = document.createElement('div');
      copy.className = 'mind-export-snapshot';
      copy.setAttribute('aria-hidden', 'true');
      copy.style.cssText = 'position:fixed;left:-200vw;top:0;pointer-events:none;overflow:hidden;';
      copy.style.width = target.clientWidth + 'px';
      copy.style.height = target.clientHeight + 'px';
      target.parentElement!.append(copy);
      let dispose = () => {};
      let shot: Awaited<ReturnType<typeof snapdom>>;
      try {
        if (map.type === 'visual') {
          const { mountVisualSnapshot } = await import('./adapters/VisualMindEditorAdapter');
          dispose = mountVisualSnapshot(
            copy,
            structuredClone(validateTree(map.visualData)),
            map.settings.direction,
            getTheme(map.settings.themeId, theme.value),
          );
        } else {
          const canvas = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          canvas.classList.add('markmap');
          canvas.style.cssText = 'display:block;width:100%;height:100%';
          copy.append(canvas);
          const snapshot = new MarkmapAdapter();
          dispose = () => snapshot.dispose();
          checkOutline(map.markdown);
          await snapshot.mount(
            canvas,
            map.markdown,
            getMindAccent(map.settings.themeId, theme.value),
          );
          await snapshot.fit();
        }
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        if (disposed || docs.activation.value !== activation || !current.value || !active.value)
          return;
        shot = await snapdom(copy, {
          scale: 2,
          backgroundColor: theme.value === 'dark' ? '#171b22' : '#f8fafc',
        });
      } finally {
        dispose();
        copy.remove();
      }
      blob =
        format === 'svg'
          ? await shot.toBlob({ type: 'svg' })
          : await canvasFile(await shot.toCanvas(), format);
    }
    if (!disposed && docs.activation.value === activation && current.value)
      download(blob, doc.title + '.' + format);
  } catch {
    warn(defaultT('mind.exportError'));
  } finally {
    exporting.value = false;
  }
}
</script>
<template>
  <DocumentWindow
    :name="defaultT('mind.title')"
    icon="mind"
    :docs="docs"
    :files="files"
    :visible="visible"
    :is-foreground="isForeground"
    :file-actions="fileActions"
    :export-actions="exportActions"
    :view-commands="windowView"
    @create="create()"
    @drop.capture="dropJson"
    @keydown.capture="shortcuts"
  >
    <template #welcome-actions>
      <button :disabled="docs.busy.value" @click="create(true)">
        {{ defaultT('mind.createOutline') }}
      </button>
      <button :disabled="docs.busy.value" @click="picker?.click()">
        {{ defaultT('mind.import') }}
      </button>
    </template>
    <template #auxiliary>
      <input hidden ref="picker" type="file" accept=".md,.txt,.json,.mind" @change="importFile" />
      <input
        hidden
        ref="picture"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        @change="addPicture"
      />
    </template>
    <template #intro>{{ defaultT('mind.intro') }}</template>

    <template #default v-if="data">
      <div v-show="!collapsed" class="doc-tools mind-toolbar">
        <template v-if="data.type === 'visual'">
          <div class="editor-group" role="group" :aria-label="defaultT('common.edit')">
            <button
              :disabled="!ready || !canUndo"
              :aria-label="defaultT('documents.undo')"
              :title="defaultT('documents.undo')"
              @click="visual?.undo()"
            >
              <UiIcon name="undo" :size="18" />
            </button>
            <button
              :disabled="!ready || !canRedo"
              :aria-label="defaultT('documents.redo')"
              :title="defaultT('documents.redo')"
              @click="visual?.redo()"
            >
              <UiIcon name="redo" :size="18" />
            </button>
          </div>
          <div class="editor-group" role="group" :aria-label="defaultT('mind.nodeActions')">
            <button
              class="tree-action"
              :disabled="!ready"
              :title="rootSelected ? defaultT('mind.rootAddHint') : defaultT('mind.child')"
              @click="visual?.addChild()"
            >
              {{ defaultT(rootSelected ? 'mind.branch' : 'mind.child') }}
            </button>
            <button
              class="tree-action"
              :title="rootSelected ? defaultT('mind.noSibling') : defaultT('mind.sibling')"
              :disabled="!ready || !selected || rootSelected"
              @click="visual?.addSibling()"
            >
              {{ defaultT('mind.sibling') }}
            </button>
          </div>
        </template>
        <div v-else class="editor-group" role="group" :aria-label="defaultT('mind.paneModes')">
          <button :aria-pressed="split?.mode === 'first'" @click="split?.setMode('first')">
            {{ defaultT('documents.source') }}
          </button>
          <button
            v-if="!split?.compact"
            :aria-pressed="split?.mode === 'split'"
            @click="split?.setMode('split')"
          >
            {{ defaultT('mind.split') }}
          </button>
          <button :aria-pressed="split?.mode === 'second'" @click="split?.setMode('second')">
            {{ defaultT('documents.canvas') }}
          </button>
        </div>
        <div class="editor-group mind-view">
          <EditorMenu
            :label="defaultT('documents.view')"
            icon="layout"
            :entries="viewEntries"
            :visible="visible"
            :is-foreground="isForeground"
            @select="chooseView"
          />
          <EditorMenu
            :label="defaultT('documents.more')"
            icon="more"
            icon-only
            :entries="[
              {
                id: 'convert',
                label: conversionLabel(data.type),
                icon: 'copy',
                disabled: docs.blocked.value,
              },
            ]"
            :visible="visible"
            :is-foreground="isForeground"
            @select="requestConversion"
          />
        </div>
      </div>
      <AppContentState
        v-if="loading"
        kind="loading"
        layout="inline"
        :label="defaultT('documents.loadingEditor')"
      />
      <AppContentState
        v-else-if="error"
        kind="error"
        layout="inline"
        :label="error"
        :detail="loadFailed ? defaultT('documents.retryEditorHint') : undefined"
        :action-label="loadFailed ? defaultT('documents.retryEditor') : undefined"
        @action="loadAttempt++"
      />
      <div v-if="data.type === 'visual'" class="mind-workspace">
        <div
          class="mind-host"
          ref="host"
          @keydown.stop="nodeMenuKeyboard"
          @contextmenu.prevent.stop="nodeMenuPointer"
          @paste.stop
          @drop.stop.prevent
        />
        <div
          v-if="ready && rootSelected && !data.visualData.nodeData.children?.length"
          class="branch-start"
        >
          <button class="meowv-os-secondary-button" @click="visual?.addChild()">
            {{ defaultT('mind.firstBranch') }}
          </button>
          <small>{{ defaultT('mind.editHint') }}</small>
        </div>
        <div v-if="ready && selected" class="node-actions">
          <EditorMenu
            ref="nodeMenu"
            :label="defaultT('mind.nodeActions')"
            icon="more"
            :entries="nodeEntries"
            :visible="visible"
            :is-foreground="isForeground"
            @select="nodeAction"
          />
        </div>
        <div v-if="ready" class="editor-zoom" role="group" :aria-label="defaultT('documents.zoom')">
          <button
            :aria-label="defaultT('documents.zoomOut')"
            :title="defaultT('documents.zoomOut')"
            @click="control?.zoomOut()"
          >
            −
          </button>
          <button
            :aria-label="defaultT('documents.zoomIn')"
            :title="defaultT('documents.zoomIn')"
            @click="control?.zoomIn()"
          >
            ＋
          </button>
          <button @click="control?.fit()">{{ defaultT('documents.fit') }}</button>
        </div>
      </div>
      <SplitView preference="mind" v-else ref="split" hide-tabs>
        <template #source>
          <textarea
            :aria-label="defaultT('mind.outline')"
            :value="data.markdown"
            maxlength="200000"
            @input="
              docs.change({ ...data, markdown: ($event.target as HTMLTextAreaElement).value })
            "
          />
        </template>
        <div class="outline-preview">
          <svg
            ref="svg"
            class="markmap"
            :aria-busy="(!ready && !error) || undefined"
            @click.capture="($event.target as Element).closest('a') && $event.preventDefault()"
          />
          <div
            v-if="ready"
            class="editor-zoom"
            role="group"
            :aria-label="defaultT('documents.zoom')"
          >
            <button
              :aria-label="defaultT('documents.zoomOut')"
              :title="defaultT('documents.zoomOut')"
              @click="control?.zoomOut()"
            >
              −
            </button>
            <button
              :aria-label="defaultT('documents.zoomIn')"
              :title="defaultT('documents.zoomIn')"
              @click="control?.zoomIn()"
            >
              ＋
            </button>
            <button @click="control?.fit()">{{ defaultT('documents.fit') }}</button>
          </div>
        </div>
      </SplitView>
    </template>
  </DocumentWindow>
  <Teleport v-if="conversion" :to="conversionPortal()">
    <MeowvOSModal
      :title="conversionLabel(conversion.type)"
      :close-label="defaultT('common.cancel')"
      :confirm-label="defaultT('mind.createCopy')"
      :description-id="conversionDescription"
      :max-width="440"
      :draggable="false"
      :maximizable="false"
      :z-index="630"
      @close="conversion = undefined"
      @confirm="convert"
    >
      <p :id="conversionDescription" class="conversion-description">
        {{ defaultT(conversion.type === 'visual' ? 'mind.confirmOutline' : 'mind.confirmVisual') }}
      </p>
    </MeowvOSModal>
  </Teleport>
</template>
<style scoped>
.mind-toolbar {
  container-type: inline-size;
  flex: none;
  background: var(--surface);
}
.mind-toolbar .editor-group.mind-view {
  margin-inline-start: auto;
}
.mind-toolbar button[aria-pressed='true'] {
  font-weight: var(--font-weight-semibold);
}
.mind-workspace,
.mind-host,
.outline-preview {
  width: 100%;
  height: 100%;
  position: relative;
}
.mind-workspace {
  flex: 1;
  min-height: 0;
}
.mind-host {
  min-height: 0;
  position: relative;
  overflow: hidden;
  isolation: isolate;
}
.mind-host :deep(.mind-node-selected) {
  box-shadow: inset 0 -2px 0 var(--accent-color, var(--meowv-os-accent));
}
.branch-start {
  position: absolute;
  inset-inline: 0;
  top: calc(50% + 48px);
  display: grid;
  justify-items: center;
  gap: 6px;
  pointer-events: none;
  color: var(--text-muted);
}
.branch-start button {
  pointer-events: auto;
}
@container (max-width:440px) {
  .branch-start small {
    display: none;
  }
}
.node-actions {
  position: absolute;
  inset-inline-start: var(--space-3);
  inset-block-end: var(--space-3);
  z-index: 2;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-control);
  background: var(--surface);
  box-shadow: var(--tile-shadow);
}
.node-actions :deep(button) {
  min-height: var(--control-size-compact);
  padding-inline: var(--space-2);
}
.node-actions :deep(button:hover),
.node-actions :deep(button[aria-expanded='true']) {
  background-color: var(--meowv-os-selected);
}
.node-actions :deep(button:focus-visible) {
  background-color: var(--meowv-os-focus);
}
.conversion-description {
  padding: 16px 20px 24px;
  color: var(--text);
  font-size: var(--text-body-size);
  line-height: 1.6;
}
@container (max-width: 440px) {
  .mind-view :deep(.editor-menu-trigger > span),
  .mind-view :deep(.editor-menu-trigger > svg:not(:first-child)) {
    display: none;
  }
}
@media (pointer: coarse) {
  .node-actions :deep(button) {
    min-height: var(--control-size-touch);
  }
}
.markmap,
textarea {
  display: block;
  width: 100%;
  height: 100%;
  color: var(--text);
  --markmap-text-color: var(--text);
}
textarea {
  padding: 18px;
  resize: none;
  user-select: text;
  font:
    14px/1.8 ui-monospace,
    monospace;
}
</style>
