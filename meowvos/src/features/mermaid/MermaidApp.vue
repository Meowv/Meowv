<script setup lang="ts">
import { showToast } from '@/shared/composables/useToast';
import { useLocalPreference } from '@/shared/composables/useLocalPreference';
import { defaultT } from '@/i18n';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { ref, computed, watch, shallowRef, nextTick, onBeforeUnmount, useId } from 'vue';
import DocumentWindow from '@/shared/documents/DocumentWindow.vue';
import SplitView from '@/shared/documents/SplitView.vue';
import EditorMenu from '@/shared/documents/EditorMenu.vue';
import type { EditorFileAction } from '@/shared/documents/editorMenu';
import type { WindowCommand } from '@/shared/windows/commands';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import { UiIcon } from '@/shared/icons';
import { useDocuments, warn, type EditorProps } from '@/shared/documents/useDocuments';
import { useAppearance } from '@/shared/documents/useAppearance';
import { download, exportSvg } from '@/shared/documents/export';
import { isPopupEscape, restorePopupFocus } from '@/shared/windows/popupFocus';
import { checkDiagram, renderDiagram } from '@/core/mermaid/render';
import {
  diagramError,
  markdownDiagrams,
  readDiagram,
  writeDiagram,
  safeConfig,
  type Diagram,
} from './services/documents';
import {
  DEFAULT_VISUAL_CONFIG,
  MERMAID_CURVE_OPTIONS,
  updateDocumentVisualConfig,
  visualConfigFromDocument,
  type MermaidVisualConfig,
  renderConfigForTheme,
  MERMAID_THEME_OPTIONS,
} from './services/config';
import { MERMAID_EXAMPLES } from './examples';
import { MermaidEditingSession } from './visual/MermaidEditingSession';
defineOptions({ inheritAttrs: false });
const props = defineProps<EditorProps & { isForeground?: () => boolean }>();
const docs = useDocuments(props, 'mermaid', 'mmd', readDiagram, writeDiagram, 10);
const { current, active } = docs;
const theme = useAppearance();
const splitView = ref<InstanceType<typeof SplitView>>();
const src = ref<HTMLElement>(),
  canvas = ref<HTMLElement>();
type Panel = 'importMd' | 'templates' | 'config' | 'history' | 'export';
const FORMATS = ['svg', 'png', 'jpg', 'webp', 'pdf', 'mmd', 'md', 'json'] as const;
type Output = (typeof FORMATS)[number];
const sourceOutput = (format: Output) => format === 'mmd' || format === 'md' || format === 'json';
const exportFormat = ref<Output>('png');
const configFieldId = useId();
const panel = ref<Panel | ''>(''),
  grid = useLocalPreference('mermaid-grid', true, (v) => typeof v === 'boolean'),
  scale = ref(1),
  background = ref(''),
  ratio = ref(2);
const error = ref(''),
  emptyPreview = ref(false),
  hasPreview = ref(false),
  waiting = ref(false),
  loading = ref(false),
  loadFailed = ref(false),
  loadAttempt = ref(0),
  editable = ref(false),
  action = ref(''),
  connectable = ref(false),
  connecting = ref(false);
const session = shallowRef<MermaidEditingSession>();
let editor: ReturnType<typeof import('./monaco').createEditor> | undefined;
const configText = computed(() => current.value?.content.configText ?? '{}');
const config = computed(() => {
  try {
    return renderConfigForTheme(safeConfig(configText.value), theme.value);
  } catch {
    return null;
  }
});
const fields = ['fontSize', 'nodeSpacing', 'rankSpacing'] as const;
const visual = computed(() =>
  config.value ? visualConfigFromDocument(safeConfig(configText.value)) : null,
);
function configure(patch?: Partial<MermaidVisualConfig>) {
  const doc = current.value;
  if (!doc) return;
  try {
    const next = patch ? updateDocumentVisualConfig(safeConfig(configText.value), patch) : {};
    docs.change({ ...doc.content, configText: JSON.stringify(next, null, 2) });
  } catch {
    warn(defaultT('mermaid.fixConfig'));
  }
}
const canUndo = ref(false),
  canRedo = ref(false);
function insertExample() {
  const model = editor?.getModel();
  if (!model || model.getValue().trim() || loading.value || loadFailed.value) return;
  editor?.pushUndoStop();
  editor?.executeEdits('example', [
    { range: model.getFullModelRange(), text: defaultT('mermaid.example') },
  ]);
  editor?.pushUndoStop();
  if (splitView.value?.mode !== 'second') editor?.focus();
}
const choice = ref(0);
const sample = ref('');
const templateQuery = ref('');
const templateSelect = ref<HTMLSelectElement>();
const templateOptions = computed(() => {
  const query = templateQuery.value.trim().toLocaleLowerCase();
  return MERMAID_EXAMPLES.map((item, index) => ({ item, index })).filter(({ item }) =>
    [item.category, item.title, item.id].some((value) => value.toLocaleLowerCase().includes(query)),
  );
});
watch(templateOptions, (items) => {
  if (!items.some(({ index }) => index === choice.value)) choice.value = items[0]?.index ?? -1;
});
const example = computed(() => MERMAID_EXAMPLES[choice.value]);
function focusTemplates(event: KeyboardEvent) {
  if (
    event.key === 'ArrowDown' &&
    !event.isComposing &&
    event.keyCode !== 229 &&
    templateSelect.value
  ) {
    event.preventDefault();
    templateSelect.value.focus();
  }
}
const line = ref(0);
const flowWindow = ref<HTMLElement>();
const sheet = ref<HTMLElement>();
let trigger: HTMLElement | undefined;
let returnTarget: HTMLElement | undefined;

function openPanel(next: Panel, source?: MouseEvent | HTMLElement) {
  const candidate =
    source instanceof HTMLElement ? source : (source?.currentTarget ?? document.activeElement);
  trigger =
    candidate instanceof HTMLElement && flowWindow.value?.contains(candidate)
      ? candidate
      : undefined;
  panel.value = next;
}
function closePanel() {
  returnTarget = trigger;
  trigger = undefined;
  panel.value = '';
}
function onPanelEscape(event: KeyboardEvent) {
  if (!panel.value || !isPopupEscape(event)) return;
  event.preventDefault();
  event.stopPropagation();
  closePanel();
}
watch(
  panel,
  (open) => {
    const focus = open
      ? sheet.value?.querySelector<HTMLElement>('[data-panel-focus], .desktop-search input')
      : returnTarget;
    returnTarget = undefined;
    if (props.visible && focus && !focus.closest('[inert]')) restorePopupFocus(focus);
  },
  { flush: 'post' },
);

watch([choice, panel, theme, () => props.visible], async (_, __, cleanup) => {
  sample.value = '';
  if (panel.value !== 'templates' || !props.visible) return;
  let stale = false;
  cleanup(() => (stale = true));
  const item = example.value;
  if (!item) return;
  try {
    const svg = await renderDiagram(
      item.source,
      renderConfigForTheme(item.config ?? {}, theme.value),
    );
    if (!stale) sample.value = svg;
  } catch {
    if (!stale) sample.value = defaultT('mermaid.unsafe');
  }
});
function create(source = '', configText = '{}', title = defaultT('mermaid.untitled')) {
  if (panel.value) closePanel();
  void docs.add({ source, configText }, title);
}
function chooseTheme(value: string) {
  const doc = current.value;
  if (!doc) return;
  try {
    docs.change({
      ...doc.content,
      configText: JSON.stringify({ ...safeConfig(configText.value), theme: value }, null, 2),
    });
  } catch {
    warn(defaultT('mermaid.fixConfig'));
  }
}
async function locate() {
  const target = editor;
  const targetLine = line.value;
  if (!target || !targetLine || !active.value) return;

  splitView.value?.showSource();
  await nextTick();
  if (
    target !== editor ||
    !active.value ||
    targetLine !== line.value ||
    !src.value?.clientWidth ||
    !src.value.clientHeight
  )
    return;

  target.layout();
  target.setPosition({ lineNumber: targetLine, column: 1 });
  target.revealLineInCenter(targetLine);
  target.focus();
}
function restore(entry: Diagram) {
  if (!current.value) return;
  create(
    entry.source,
    entry.configText,
    defaultT('mermaid.historyCopy', { title: current.value.title }),
  );
}
watch(
  [docs.activation, active, src, canvas, theme, loadAttempt],
  async (_, __, cleanup) => {
    const doc = current.value,
      host = src.value,
      target = canvas.value;
    if (!doc || !active.value || !host || !target) return;
    let stale = false;
    const id = doc.id;
    loading.value = true;
    loadFailed.value = false;
    waiting.value = true;
    error.value = '';
    emptyPreview.value = false;
    hasPreview.value = false;
    line.value = 0;
    editable.value = false;
    action.value = '';
    connectable.value = false;
    connecting.value = false;
    const discard = () => {
      stale = true;
      session.value?.dispose();
      session.value = undefined;
      editor?.dispose();
      editor = undefined;
      host.replaceChildren();
      target.replaceChildren();
    };
    cleanup(discard);
    try {
      const { createEditor } = await import('./monaco');
      if (stale) return;
      editor = createEditor(host, doc.content.source, theme.value === 'dark');
      editor.updateOptions({ readOnly: true });
      const runtime = new MermaidEditingSession({
        code: doc.content.source,
        config: config.value ?? {},
        container: target,
        monacoEditor: editor,
        onRollback: () => warn(defaultT('mermaid.rollback')),
        onCodeChange(source) {
          if (stale || current.value?.id !== id) return;
          if (source.length > 200000) {
            runtime.undo();
            warn(defaultT('mermaid.tooLong'));
            return;
          }
          canUndo.value = runtime.canUndo;
          canRedo.value = runtime.canRedo;
          waiting.value = true;
          docs.change({ source, configText: configText.value });
        },
        onRender(result) {
          if (stale || current.value?.id !== id) return;
          waiting.value = false;
          canUndo.value = runtime.canUndo;
          canRedo.value = runtime.canRedo;
          editable.value = runtime.editable;
          connectable.value = runtime.connectable;
          if (!connectable.value && connecting.value) {
            connecting.value = false;
            runtime.setTool('select');
          }
          action.value = runtime.addAction?.label ?? '';
          emptyPreview.value = result.empty;
          if (result.empty) hasPreview.value = false;
          else if (result.ok && config.value) hasPreview.value = true;
          if (result.ok || result.empty) {
            error.value = '';
            line.value = 0;
          } else {
            const problem = diagramError(result.error, editor?.getModel()?.getLineCount() ?? 1);
            error.value = problem.message;
            line.value = problem.line;
          }
        },
        onViewportScale(n) {
          if (!stale) scale.value = n;
        },
      });
      session.value = runtime;
      await runtime.mount();
      if (!stale) editor?.updateOptions({ readOnly: false });
      if (!stale && !doc.content.source.trim()) await runtime.render();
      if (!stale) loading.value = false;
    } catch {
      if (!stale) {
        discard();
        hasPreview.value = false;
        waiting.value = false;
        loading.value = false;
        loadFailed.value = true;
      }
    }
  },
  { flush: 'post' },
);
watch(config, (value, _, cleanup) => {
  const runtime = session.value;
  if (!value || !runtime) return;
  waiting.value = true;
  const timer = setTimeout(() => {
    if (session.value === runtime) runtime.setConfig(value);
  }, 250);
  cleanup(() => clearTimeout(timer));
});
const valid = computed(
  () =>
    !!config.value &&
    !loading.value &&
    !loadFailed.value &&
    hasPreview.value &&
    !error.value &&
    !emptyPreview.value &&
    !waiting.value &&
    !!current.value?.content.source.trim(),
);
let job = 0;
const exporting = ref(false);
function cancel() {
  job++;
  exporting.value = false;
}
onBeforeUnmount(cancel);
watch([active, docs.activation], cancel);
function canExport(format: Output) {
  return sourceOutput(format)
    ? !!config.value && !!current.value?.content.source.trim()
    : valid.value;
}
function beginOutput(format: Output, anchor?: HTMLElement) {
  if (!canExport(format) || exporting.value) return;
  if (sourceOutput(format)) void output(format);
  else {
    exportFormat.value = format;
    openPanel('export', anchor);
  }
}
const exportActions = computed<EditorFileAction[]>(() =>
  exporting.value
    ? [{ id: 'cancel-export', label: defaultT('mermaid.cancelExport'), run: cancel }]
    : FORMATS.map((format) => ({
        id: 'export-' + format,
        label: defaultT('documents.exportFormat', { format: format.toUpperCase() }),
        icon: 'download',
        disabled: !canExport(format),
        divider: format === 'mmd',
        run: (anchor) => beginOutput(format, anchor),
      })),
);
const mdInput = ref<HTMLInputElement>();
const mdBlocks = shallowRef<Diagram[]>([]);
const mdTitle = ref('');
async function importMarkdown() {
  const input = mdInput.value,
    file = input?.files?.[0];
  if (!input || !file) return;
  input.value = '';
  try {
    const blocks = await markdownDiagrams(file);
    if (!input.isConnected || !props.visible) return;
    if (!blocks.length) throw new Error();
    mdTitle.value = file.name.replace(/\.[^.]+$/, '');
    if (blocks.length === 1) importBlock(blocks[0], 0);
    else {
      mdBlocks.value = blocks;
      openPanel('importMd');
    }
  } catch {
    warn(defaultT('mermaid.mdError'));
  }
}
function importBlock(entry: Diagram, index: number) {
  try {
    checkDiagram(entry.source);
    const config = JSON.stringify(safeConfig(entry.configText), null, 2);
    create(entry.source, config, mdTitle.value + ' · ' + (index + 1));
    mdBlocks.value = [];
  } catch {
    warn(defaultT('mermaid.mdUnsafe'));
  }
}
const fileActions = computed<EditorFileAction[]>(() => [
  {
    id: 'import-md',
    label: defaultT('mermaid.importMd'),
    icon: 'import',
    disabled: docs.busy.value,
    run: () => mdInput.value?.click(),
  },
  {
    id: 'templates',
    label: defaultT('mermaid.templates'),
    icon: 'layout-grid',
    disabled: docs.busy.value,
    run: (anchor) => openPanel('templates', anchor),
  },
]);
const MODES = [
  ['first', 'documents.source'],
  ['split', 'mermaid.split'],
  ['second', 'documents.canvas'],
] as const;
const windowView = computed<WindowCommand[]>(() => [
  ...MODES.map(([mode, label]): WindowCommand => ({
    id: 'view.mermaid-' + mode,
    section: 'view',
    label: defaultT(label),
    icon: mode === 'first' ? 'code' : mode === 'split' ? 'layout' : 'shapes',
    checked: splitView.value?.mode === mode,
    radio: true,
    enabled: !!current.value && !!splitView.value && (mode !== 'split' || !splitView.value.compact),
    invoke: () => splitView.value?.setMode(mode),
  })),
  {
    id: 'view.mermaid-grid',
    section: 'view',
    label: defaultT('mermaid.grid'),
    icon: 'layout-grid',
    checked: grid.value,
    enabled: !!current.value,
    invoke: () => setView('grid'),
  },
]);
const viewEntries = computed<MenuEntry[]>(() => [
  { id: 'grid', label: defaultT('mermaid.grid'), checked: grid.value, checkbox: true },
  ...MERMAID_THEME_OPTIONS.map(({ label, value }, i) => ({
    id: 'theme:' + value,
    label,
    checked: value === config.value?.theme,
    divider: i === 0,
    disabled: !config.value,
  })),
]);
function setView(id: string) {
  if (id === 'grid') grid.value = !grid.value;
  else chooseTheme(id.slice('theme:'.length));
}
async function copyDiagram(id: string) {
  const doc = current.value;
  if (!doc) return;
  try {
    if (id === 'copy-source') await navigator.clipboard.writeText(doc.content.source);
    else {
      const options = config.value;
      if (!options || !valid.value) return;
      const png = renderDiagram(doc.content.source, options).then((svg) =>
        exportSvg(svg, 'png', 1, ''),
      );
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    }
    showToast(defaultT('mermaid.copied'));
  } catch {
    warn(defaultT('mermaid.clipboardError'));
  }
}
function chooseMore(id: string, anchor: HTMLElement) {
  if (id.startsWith('copy-')) void copyDiagram(id);
  else openPanel(id === 'config' ? 'config' : 'history', anchor);
}
const moreEntries = computed<MenuEntry[]>(() => [
  {
    id: 'copy-source',
    label: defaultT('mermaid.copySource'),
    icon: 'copy',
    disabled: !current.value?.content.source,
  },
  { id: 'copy-png', label: defaultT('mermaid.copyPng'), icon: 'image', disabled: !valid.value },
  { id: 'config', label: defaultT('mermaid.config'), icon: 'settings' },
  { id: 'history', label: defaultT('mermaid.history'), icon: 'clock' },
]);
async function output(format: Output) {
  const doc = current.value;
  if (!doc || !config.value || !canExport(format) || exporting.value) return;
  const mark = ++job;
  exporting.value = true;
  try {
    const blob = sourceOutput(format)
      ? await writeDiagram(doc.content, doc, format)
      : await exportSvg(
          await renderDiagram(doc.content.source, config.value),
          format,
          ratio.value,
          background.value,
        );
    if (job === mark)
      download(blob, doc.title + (format === 'json' ? '.mermaid.json' : '.' + format));
  } catch {
    if (job === mark) warn(defaultT('mermaid.exportError'));
  } finally {
    if (mark === job) exporting.value = false;
  }
}
</script>
<template>
  <div ref="flowWindow" class="flow-window" @keydown.esc="onPanelEscape">
    <DocumentWindow
      :name="defaultT('mermaid.title')"
      icon="mermaid"
      :docs="docs"
      :files="files"
      :visible="visible"
      :is-foreground="isForeground"
      :file-actions="fileActions"
      :export-actions="exportActions"
      :view-commands="windowView"
      @create="create()"
    >
      <template #auxiliary
        ><input
          type="file"
          accept=".md,.markdown,.mdown,.mkd"
          ref="mdInput"
          hidden
          @change="importMarkdown"
      /></template>
      <template #welcome-actions
        ><button :disabled="docs.busy.value" @click="openPanel('templates', $event)">
          {{ defaultT('mermaid.fromTemplate') }}
        </button></template
      >
      <template #open v-if="current"
        ><button
          class="template"
          :aria-expanded="panel === 'templates'"
          @click="panel === 'templates' ? closePanel() : openPanel('templates', $event)"
        >
          {{ defaultT('mermaid.templates') }}
        </button></template
      >
      <template #intro>{{ defaultT('mermaid.intro') }}</template>
      <template v-if="exporting" #export
        ><button @click="cancel">{{ defaultT('mermaid.cancelExport') }}</button></template
      >
      <template v-if="current" #default>
        <div class="doc-tools mermaid-toolbar">
          <div class="editor-group" role="group" :aria-label="defaultT('common.edit')">
            <button
              :aria-label="defaultT('documents.undo')"
              :title="defaultT('documents.undo')"
              :disabled="loading || loadFailed || !canUndo"
              @click="session?.undo()"
            >
              <UiIcon name="undo" :size="18" />
            </button>
            <button
              :aria-label="defaultT('documents.redo')"
              :title="defaultT('documents.redo')"
              :disabled="loading || loadFailed || !canRedo"
              @click="session?.redo()"
            >
              <UiIcon name="redo" :size="18" />
            </button>
          </div>
          <div
            v-if="action || connectable"
            class="editor-group flow-actions"
            role="group"
            :aria-label="defaultT('documents.canvas')"
          >
            <button
              v-if="action"
              :disabled="!editable || !valid"
              :aria-label="action"
              :title="action"
              @click="session?.addEntity()"
            >
              <UiIcon name="add" :size="18" /><span>{{ action }}</span>
            </button>
            <button
              v-if="connectable"
              :aria-pressed="connecting"
              :disabled="!valid"
              :aria-label="defaultT('mermaid.connect')"
              :title="defaultT('mermaid.connect')"
              @click="
                connecting = !connecting;
                session?.setTool(connecting ? 'connect' : 'select');
              "
            >
              <UiIcon name="link-add" :size="18" /><span>{{ defaultT('mermaid.connect') }}</span>
            </button>
          </div>
          <div
            class="editor-group flow-modes"
            role="group"
            :aria-label="defaultT('mermaid.viewModes')"
          >
            <button
              :aria-pressed="splitView?.mode === 'first'"
              @click="splitView?.setMode('first')"
            >
              {{ defaultT('documents.source') }}
            </button>
            <button
              v-if="!splitView?.compact"
              :aria-pressed="splitView?.mode === 'split'"
              @click="splitView?.setMode('split')"
            >
              {{ defaultT('mermaid.split') }}
            </button>
            <button
              :aria-pressed="splitView?.mode === 'second'"
              @click="splitView?.setMode('second')"
            >
              {{ defaultT('documents.canvas') }}
            </button>
          </div>
          <div class="editor-group">
            <EditorMenu
              icon="layout"
              icon-only
              :label="defaultT('documents.view')"
              :entries="viewEntries"
              :visible="visible"
              :is-foreground="isForeground"
              @select="setView"
            />
            <EditorMenu
              icon="more"
              icon-only
              :label="defaultT('documents.more')"
              :entries="moreEntries"
              :visible="visible"
              :is-foreground="isForeground"
              @select="chooseMore"
            />
          </div>
        </div>
        <SplitView preference="mermaid" ref="splitView" hide-tabs>
          <template #source><div class="host" ref="src" /></template>
          <div class="flow-preview">
            <div
              class="host diagram"
              :class="{ grid, 'diagram-no-preview': !hasPreview }"
              ref="canvas"
              :inert="loading || loadFailed || !hasPreview || !!error || emptyPreview || !config"
              :aria-busy="loading || waiting || undefined"
            />
            <div
              v-if="emptyPreview && !waiting && !loading && !loadFailed && config && !error"
              class="flow-start"
            >
              <AppContentState
                kind="empty"
                :label="defaultT('mermaid.input')"
                :action-label="defaultT('mermaid.insert')"
                @action="insertExample"
              />
            </div>
            <small v-if="valid && !editable" class="read-only-diagram">{{
              defaultT('mermaid.sourceOnly')
            }}</small>
            <div
              v-if="hasPreview"
              class="editor-zoom"
              role="group"
              :aria-label="defaultT('documents.zoom')"
            >
              <button
                :disabled="!valid"
                :aria-label="defaultT('documents.zoomOut')"
                :title="defaultT('documents.zoomOut')"
                @click="session?.zoomBy(0.85)"
              >
                −
              </button>
              <span>{{ Math.round(scale * 100) }}%</span>
              <button
                :disabled="!valid"
                :aria-label="defaultT('documents.zoomIn')"
                :title="defaultT('documents.zoomIn')"
                @click="session?.zoomBy(1.18)"
              >
                ＋
              </button>
              <button :disabled="!valid" @click="session?.fitView()">
                {{ defaultT('documents.fit') }}
              </button>
            </div>
          </div>
        </SplitView>
        <AppContentState
          v-if="loading"
          class="flow-state"
          kind="loading"
          layout="inline"
          :label="defaultT('documents.loadingEditor')"
        />
        <AppContentState
          v-else-if="loadFailed"
          class="flow-state"
          kind="error"
          layout="inline"
          :label="defaultT('mermaid.loadError')"
          :detail="defaultT('documents.retryEditorHint')"
          :action-label="defaultT('documents.retryEditor')"
          @action="loadAttempt++"
        />
        <AppContentState
          v-else-if="!config || error"
          class="flow-state"
          kind="error"
          layout="inline"
          :label="
            defaultT('mermaid.paused', {
              reason: config ? error : defaultT('mermaid.invalidConfig'),
            })
          "
          :detail="hasPreview ? defaultT('mermaid.lastValidPreview') : undefined"
          :action-label="
            !config ? defaultT('mermaid.config') : line ? defaultT('mermaid.locate') : undefined
          "
          @action="!config ? openPanel('config') : locate()"
        />
        <AppContentState
          v-else-if="emptyPreview && splitView?.mode === 'first'"
          :action-label="defaultT('mermaid.insert')"
          @action="insertExample"
          class="flow-state"
          kind="empty"
          layout="inline"
          :label="defaultT('mermaid.input')"
        />
      </template>
    </DocumentWindow>
    <div
      v-if="panel"
      ref="sheet"
      class="sheet"
      role="region"
      :aria-label="defaultT('mermaid.' + panel)"
    >
      <div>
        <b>{{ defaultT('mermaid.' + panel) }}</b><button @click="closePanel">
          {{ defaultT('common.close') }}
        </button>
      </div>
      <template v-if="panel === 'importMd'">
        <button
          v-for="(block, i) in mdBlocks"
          :key="i"
          :data-panel-focus="i === 0 ? '' : undefined"
          @click="importBlock(block, i)"
        >
          {{ i + 1 }} · {{ block.source.slice(0, 90) }}
        </button>
      </template>
      <template v-else-if="panel === 'templates'">
        <DesktopSearch
          v-model="templateQuery"
          :label="defaultT('mermaid.searchTemplates')"
          :clear-label="defaultT('common.clearSearch')"
          @keydown="focusTemplates"
        />
        <select
          v-if="templateOptions.length"
          v-model="choice"
          ref="templateSelect"
          size="4"
          :aria-label="defaultT('mermaid.pickTemplate')"
        >
          <option v-for="{ item, index } in templateOptions" :key="item.id" :value="index">
            {{ item.category }} · {{ item.title }}
          </option>
        </select>
        <AppContentState
          v-else
          kind="empty"
          layout="inline"
          :label="defaultT('mermaid.noTemplates')"
        />
        <div v-if="example" class="sample" v-html="sample || defaultT('mermaid.rendering')" />
        <button
          :disabled="!example || !sample.startsWith('<svg')"
          @click="
            example &&
            create(
              example.source,
              example.configText ?? JSON.stringify(example.config ?? {}, null, 2),
              example.title,
            )
          "
        >
          {{ defaultT('mermaid.fromTemplate') }}
        </button>
      </template>
      <template v-else-if="current && panel === 'export'">
        <label class="export-field">
          {{ defaultT('mermaid.format') }}
          <select v-model="exportFormat" data-panel-focus>
            <option
              v-for="format in FORMATS.filter((item) => !sourceOutput(item))"
              :key="format"
              :value="format"
            >
              {{ format.toUpperCase() }}
            </option>
          </select>
        </label>
        <label class="export-field"
          >{{ defaultT('mermaid.scale') }}
          <select v-model="ratio">
            <option v-for="n in [1, 2, 3]" :key="n" :value="n">{{ n }}×</option>
          </select></label
        >
        <label class="export-field"
          >{{ defaultT('mermaid.background') }}
          <select v-model="background">
            <option value="">{{ defaultT('mermaid.transparent') }}</option>
            <option value="#fff">{{ defaultT('mermaid.white') }}</option>
            <option value="#1b202b">{{ defaultT('documents.dark') }}</option>
          </select></label
        >
        <button
          class="export-confirm"
          :disabled="!valid || exporting"
          @click="
            closePanel();
            output(exportFormat);
          "
        >
          {{ defaultT('documents.export') }}
        </button>
      </template>
      <template v-else-if="current && panel === 'config'">
        <template v-if="visual">
          <label class="export-field" v-for="field in fields" :key="field"
            >{{ defaultT('mermaid.' + field) }}
            <input
              type="range"
              :min="field === 'fontSize' ? 10 : 0"
              :max="field === 'fontSize' ? 48 : 240"
              :value="visual[field]"
              @input="configure({ [field]: ($event.target as HTMLInputElement).valueAsNumber })"
            /><output>{{ visual[field] }}</output></label
          >
          <label class="export-field"
            >{{ defaultT('mermaid.curve')
            }}<select
              :value="visual.curve"
              @change="
                configure({
                  curve: ($event.target as HTMLSelectElement).value as MermaidVisualConfig['curve'],
                })
              "
            >
              <option v-for="item in MERMAID_CURVE_OPTIONS" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select></label
          >
          <label
            ><input
              type="checkbox"
              :checked="visual.look === 'handDrawn'"
              @change="configure({ look: visual.look === 'handDrawn' ? 'classic' : 'handDrawn' })"
            />{{ defaultT('mermaid.hand') }}</label
          >
          <label
            ><input
              type="checkbox"
              :checked="visual.htmlLabels"
              @change="configure({ htmlLabels: !visual.htmlLabels })"
            />{{ defaultT('mermaid.html') }}</label
          >
          <button @click="configure(DEFAULT_VISUAL_CONFIG)">
            {{ defaultT('mermaid.resetCommon') }}
          </button>
        </template>
        <button @click="configure()">{{ defaultT('mermaid.resetAll') }}</button>
        <label :for="configFieldId">{{ defaultT('mermaid.configLabel') }}</label>
        <textarea
          :id="configFieldId"
          :value="configText"
          data-panel-focus
          maxlength="120000"
          @input="
            docs.change({
              ...current.content,
              configText: ($event.target as HTMLTextAreaElement).value,
            })
          "
        />
      </template>
      <template v-else-if="current"
        ><button data-panel-focus @click="docs.checkpoint">
          {{ defaultT('mermaid.checkpoint') }}
        </button>
        <button v-for="(point, i) of current.history" :key="i" @click="restore(point)">
          {{ defaultT('mermaid.restore', { source: point.source.slice(0, 38) }) }}
        </button></template
      >
    </div>
  </div>
</template>
<style scoped>
.flow-window {
  position: relative;
  height: 100%;
}
.flow-start {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  overflow: auto;
}
.flow-preview {
  position: relative;
  width: 100%;
  height: 100%;
}
.mermaid-toolbar {
  container-type: inline-size;
  background: var(--surface);
}
.mermaid-toolbar .editor-group.flow-modes {
  margin-inline-start: auto;
}
.flow-modes button[aria-pressed='true'] {
  font-weight: var(--font-weight-semibold);
}
.flow-actions button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.read-only-diagram {
  position: absolute;
  inset-block-start: 10px;
  inset-inline-end: 12px;
  background: var(--surface);
  padding: 4px 8px;
  border-radius: var(--radius-control-compact);
  pointer-events: none;
}
@container (max-width: 575px) {
  .flow-actions button span {
    display: none;
  }
}
@container (max-width: 413px) {
  .mermaid-toolbar .editor-group {
    gap: 0;
    margin-inline-start: 0;
    padding-inline-start: 3px;
  }
  .mermaid-toolbar button {
    padding-inline: 5px;
  }
}
.host {
  height: 100%;
  width: 100%;
  position: relative;
  overflow: hidden;
}
.diagram {
  --mermaid-accent: var(--meowv-os-accent);
  --mw-editor-bg: var(--surface);
  --mw-chrome-bg: var(--surface);
  --mw-chrome-fg: var(--text);
  --mw-chrome-border: var(--border);
  touch-action: none;
}
/* 隐藏过期图形，但保留编辑运行时测量容器的尺寸。 */
.diagram-no-preview :deep(*) {
  visibility: hidden;
}
.diagram.grid {
  background-image: radial-gradient(var(--border) 1px, transparent 1px);
  background-size: 18px 18px;
}
.diagram :deep(.mw-error-badge),
.diagram :deep(.mw-zoom-controls) {
  display: none !important;
}
.flow-state {
  max-height: 40%;
  overflow: auto;
}
.sheet {
  position: absolute;
  right: 12px;
  top: 45px;
  bottom: 12px;
  width: min(364px, calc(100% - 24px));
  background: var(--surface);
  border: 1px solid var(--meowv-os-divider);
  box-shadow: var(--glass-shadow);
  display: flex;
  flex-direction: column;
  padding: 15px;
  gap: 12px;
  overflow: auto;
  z-index: 4;
  border-radius: var(--radius-menu);
  font-size: var(--text-control-size);
}
.sheet > div:first-child {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.sheet :is(button, select, textarea) {
  min-height: var(--control-size-compact);
  background: var(--meowv-os-input-bg);
  border-radius: 7px;
  padding: 7px;
  max-width: 100%;
}
.sheet :is(button, select, textarea):focus-visible {
  background-color: var(--meowv-os-focus);
}
.sheet select[size] {
  overflow: auto;
  min-height: 78px;
}
.sheet .export-confirm {
  align-self: end;
  padding-inline: 12px;
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
.sheet button:disabled {
  opacity: 0.45;
}
.export-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.sample,
textarea {
  flex: 1;
  min-height: 100px;
  user-select: text;
}
.sample {
  display: grid;
  place-items: center;
  overflow: auto;
}
.sample :deep(svg) {
  max-height: 100%;
  max-width: 100%;
}
</style>
