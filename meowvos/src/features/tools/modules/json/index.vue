<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { stringify } from 'lossless-json';
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconBraces,
  IconChartDots3,
  IconCheck,
  IconCopy,
  IconMessageOff,
  IconQuote,
} from '@tabler/icons-vue';
import MonacoCodeEditor from './MonacoCodeEditor.vue';
import JsonGraph from './JsonGraph.vue';
import {
  analyzeJson,
  describeJsonError,
  filterJsonText,
  format,
  looksLikeYaml,
  stripComments,
  xmlToJson,
  yamlToJson,
} from '../../shared/json';
import { download } from '../../shared/files';
import { useFileCommands, useToolCommands, type Action } from '../../session/commands';
import { useTextImport } from '../../shared/useTextImport';
import { defaultT } from '@/i18n';

const t = defaultT;

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  id?: string;
  action?: string;
  draft: Record<string, string>;
  incoming?: File;
  shown?: boolean;
}>();
const emit = defineEmits<{ dirty: [boolean]; received: [boolean] }>();

const jsonDraft = props.draft;
jsonDraft.text ??= '';
jsonDraft.path ??= '';

interface EditorHandle {
  foldAll(): Promise<void>;
  unfoldAll(): Promise<void>;
  focus(): void;
  replaceText(next: string): void;
  undo(): void;
  redo(): void;
  hasUndo(): boolean;
  hasRedo(): boolean;
  openFind(): void;
  openReplace(): void;
}
interface GraphHandle {
  fit(): void;
}

const MIN_EDITOR_WIDTH = 280;
const MIN_VISUALIZATION_WIDTH = 320;
const SEPARATOR_WIDTH = 9;
const STACKED_LAYOUT_WIDTH = 760;

const editorRef = ref<EditorHandle | null>(null);
const visualizationRef = ref<GraphHandle | null>(null);
const workspaceLayoutRef = ref<HTMLDivElement | null>(null);
const statusMessage = ref('');
const statusTone = ref<'success' | 'error'>('success');
const copiedAction = ref<'minify' | 'escape' | null>(null);
const visualizationOpen = ref(false);
const resizing = ref(false);
const editorWidthPercent = ref(clampInitialWidth(Number(jsonDraft.editorWidth) || 35));
const workspaceWidth = ref(0);

let statusTimer: ReturnType<typeof setTimeout> | undefined;
let copyTimer: ReturnType<typeof setTimeout> | undefined;
let workspaceResizeObserver: ResizeObserver | null = null;
let resizePointerId: number | null = null;
let resizeHandle: HTMLElement | null = null;

const jsonInput = computed({
  get: () => jsonDraft.text,
  set: (value: string) => {
    jsonDraft.text = value;
  },
});
const filterExpression = computed({
  get: () => jsonDraft.path ?? '',
  set: (value: string) => {
    jsonDraft.path = value;
  },
});
const hasFilter = computed(() => Boolean(filterExpression.value.trim()));
const filterOutput = computed(() => filterJsonText(jsonDraft.text, filterExpression.value));

// 校验诊断：驱动 Monaco 红色波浪线与悬浮提示（支持 JSONC 注释与尾逗号，行列与原文一致）
const diagnostics = shallowRef(analyzeJson(jsonDraft.text, false));
let diagTimer: ReturnType<typeof setTimeout> | undefined;
function runDiagnostics() {
  clearTimeout(diagTimer);
  diagnostics.value = analyzeJson(jsonDraft.text, false);
}
function scheduleDiagnostics() {
  clearTimeout(diagTimer);
  diagTimer = setTimeout(runDiagnostics, 200);
}
watch(
  () => jsonDraft.text,
  (next) => {
    emit('dirty', !!next);
    scheduleDiagnostics();
  },
  { immediate: true },
);
const errorMarker = computed(() =>
  !jsonDraft.text.trim() || diagnostics.value.ok
    ? null
    : {
        line: diagnostics.value.line,
        column: diagnostics.value.column,
        message: t('tools.json.errorPosition', {
          line: diagnostics.value.line,
          column: diagnostics.value.column,
          reason: diagnostics.value.reason,
        }),
      },
);
onBeforeUnmount(() => {
  clearTimeout(diagTimer);
  clearTimeout(statusTimer);
  clearTimeout(copyTimer);
});

const busy = ref(false);
const importError = ref('');
const openFiles = useTextImport(
  () => jsonDraft.text,
  () => props.shown,
  importError,
  (raw, file) => {
    jsonDraft.text = raw;
    runDiagnostics();
    emit('dirty', true);
    showStatus(t('tools.json.statusFileOpened', { name: file.name }));
  },
);
watch(
  () => props.incoming,
  async (file) => {
    if (!file) return;
    emit('received', await openFiles([file]));
  },
  { immediate: true },
);
watch(importError, (message) => {
  if (message) showStatus(message, 'error');
});

const past = shallowRef<unknown[]>([]),
  future = shallowRef<unknown[]>([]);
watch(
  () => jsonDraft.text,
  (text) => {
    past.value = text ? ['entry'] : [];
    future.value = [];
  },
  { immediate: true },
);
function historyUndo() {
  editorRef.value?.undo();
  past.value = editorRef.value?.hasUndo() ? ['entry'] : [];
  future.value = ['entry'];
}
function historyRedo() {
  editorRef.value?.redo();
  future.value = editorRef.value?.hasRedo() ? ['entry'] : [];
  past.value = ['entry'];
}
const historyAdapter = {
  undo: historyUndo,
  redo: historyRedo,
  past,
  future,
};

function clampInitialWidth(value: number): number {
  return Number.isFinite(value) ? Math.min(85, Math.max(15, value)) : 35;
}

const splitBounds = computed(() => {
  const width = workspaceWidth.value;
  if (width <= STACKED_LAYOUT_WIDTH) return { minimum: 0, maximum: 100 };
  return {
    minimum: (MIN_EDITOR_WIDTH / width) * 100,
    maximum: ((width - SEPARATOR_WIDTH - MIN_VISUALIZATION_WIDTH) / width) * 100,
  };
});

function clampEditorWidth(value: number): number {
  return Math.min(splitBounds.value.maximum, Math.max(splitBounds.value.minimum, value));
}

function updateWorkspaceWidth(): void {
  const width = workspaceLayoutRef.value?.getBoundingClientRect().width ?? 0;
  workspaceWidth.value = width;
  if (width > STACKED_LAYOUT_WIDTH) {
    editorWidthPercent.value = clampEditorWidth(editorWidthPercent.value);
  }
}

function fitVisualization(): void {
  void nextTick(() => visualizationRef.value?.fit());
}

function finishResize(): void {
  const pointerId = resizePointerId;
  window.removeEventListener('pointermove', moveResize);
  window.removeEventListener('pointerup', stopResize);
  window.removeEventListener('pointercancel', stopResize);
  resizePointerId = null;
  resizing.value = false;
  document.body.classList.remove('json-editor-resizing');
  if (pointerId !== null && resizeHandle?.hasPointerCapture(pointerId)) {
    resizeHandle.releasePointerCapture(pointerId);
  }
  resizeHandle = null;
  fitVisualization();
}

function startResize(event: PointerEvent): void {
  if (
    event.button !== 0 ||
    !event.isPrimary ||
    resizePointerId !== null ||
    workspaceWidth.value <= STACKED_LAYOUT_WIDTH ||
    !(event.currentTarget instanceof HTMLElement)
  ) {
    return;
  }
  resizePointerId = event.pointerId;
  resizing.value = true;
  resizeHandle = event.currentTarget;
  event.currentTarget.setPointerCapture(event.pointerId);
  window.addEventListener('pointermove', moveResize);
  window.addEventListener('pointerup', stopResize);
  window.addEventListener('pointercancel', stopResize);
  document.body.classList.add('json-editor-resizing');
}

function moveResize(event: PointerEvent): void {
  if (resizePointerId !== event.pointerId || !workspaceLayoutRef.value) return;
  const bounds = workspaceLayoutRef.value.getBoundingClientRect();
  editorWidthPercent.value = clampEditorWidth(((event.clientX - bounds.left) / bounds.width) * 100);
}

function stopResize(): void {
  if (resizePointerId === null) return;
  finishResize();
}

function handleSeparatorKeydown(event: KeyboardEvent): void {
  let nextWidth = editorWidthPercent.value;
  const step = event.shiftKey ? 10 : 2;
  if (event.key === 'ArrowLeft') nextWidth -= step;
  else if (event.key === 'ArrowRight') nextWidth += step;
  else if (event.key === 'Home') nextWidth = splitBounds.value.minimum;
  else if (event.key === 'End') nextWidth = splitBounds.value.maximum;
  else return;
  event.preventDefault();
  editorWidthPercent.value = clampEditorWidth(nextWidth);
  jsonDraft.editorWidth = String(Math.round(editorWidthPercent.value));
  fitVisualization();
}

function toggleVisualization(): void {
  if (visualizationOpen.value) finishResize();
  visualizationOpen.value = !visualizationOpen.value;
  void nextTick(updateWorkspaceWidth);
}

function showStatus(message: string, tone: 'success' | 'error' = 'success'): void {
  statusMessage.value = message;
  statusTone.value = tone;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(
    () => {
      statusMessage.value = '';
    },
    tone === 'error' ? 3600 : 1800,
  );
}

function errorText(error: unknown): string {
  if (!diagnostics.value.ok) {
    return t('tools.json.errorPosition', {
      line: diagnostics.value.line,
      column: diagnostics.value.column,
      reason: diagnostics.value.reason,
    });
  }
  return describeJsonError(jsonDraft.text, error);
}

function writeEditor(next: string): void {
  if (editorRef.value) editorRef.value.replaceText(next);
  else jsonDraft.text = next;
  jsonDraft.text = next;
  runDiagnostics();
}

function convertPastedText(input: string): { content: string; format: 'XML' | 'YAML' } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    JSON.parse(trimmed);
    return null;
  } catch {
    // 非严格 JSON 时继续识别 XML 或 YAML
  }
  if (trimmed.startsWith('<')) {
    return { content: stringify(xmlToJson(trimmed), null, 2) ?? '{}', format: 'XML' };
  }
  if (!looksLikeYaml(trimmed)) return null;
  return { content: yamlToJson(trimmed), format: 'YAML' };
}

function handleEditorPaste(text: string, event: ClipboardEvent): void {
  try {
    const converted = convertPastedText(text);
    if (!converted) return;
    event.preventDefault();
    writeEditor(converted.content);
    showStatus(t('tools.json.statusConverted', { format: converted.format }));
    editorRef.value?.focus();
  } catch (error) {
    showStatus(error instanceof Error ? error.message : t('tools.json.errorConvert'), 'error');
  }
}

function formatJson(): void {
  try {
    const next = format(jsonInput.value, false, '', false, 2, false);
    writeEditor(next);
    showStatus(t('tools.json.statusFormatted'));
    editorRef.value?.focus();
  } catch (error) {
    runDiagnostics();
    showStatus(errorText(error), 'error');
  }
}

function removeComments(): void {
  try {
    const nextValue = stripComments(jsonInput.value);
    if (nextValue === jsonInput.value) {
      showStatus(t('tools.json.statusNoComments'));
      return;
    }
    writeEditor(nextValue);
    showStatus(t('tools.json.statusCommentsRemoved'));
    editorRef.value?.focus();
  } catch (error) {
    showStatus(
      error instanceof Error ? error.message : t('tools.json.errorRemoveComments'),
      'error',
    );
  }
}

async function foldAll(): Promise<void> {
  await editorRef.value?.foldAll();
  showStatus(t('tools.json.statusFolded'));
}
async function unfoldAll(): Promise<void> {
  await editorRef.value?.unfoldAll();
  showStatus(t('tools.json.statusUnfolded'));
}

async function copyJson(mode: 'minify' | 'escape'): Promise<void> {
  try {
    const minified = format(jsonInput.value, true, '', false, 2, false);
    const content = mode === 'escape' ? JSON.stringify(minified).slice(1, -1) : minified;
    await navigator.clipboard.writeText(content);
    copiedAction.value = mode;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      if (copiedAction.value === mode) copiedAction.value = null;
    }, 1800);
    showStatus(
      mode === 'escape' ? t('tools.json.statusEscapeCopied') : t('tools.json.statusMinifyCopied'),
    );
  } catch (error) {
    runDiagnostics();
    showStatus(
      !diagnostics.value.ok || error instanceof SyntaxError
        ? errorText(error)
        : t('tools.json.errorCopy'),
      'error',
    );
  }
}

function exportJson(): void {
  if (!jsonDraft.text.trim()) return;
  download(new Blob([jsonDraft.text], { type: 'application/json;charset=utf-8' }), 'data.json');
  showStatus(t('tools.json.statusExported'));
}
useFileCommands(props, busy, () => !!jsonDraft.text.trim(), exportJson, historyAdapter);

const track = useToolCommands(props, () => actions());
function actions(): Action[] {
  const hasText = !!jsonDraft.text.trim();
  const visualizationLabel = visualizationOpen.value
    ? t('tools.json.actionCloseVisualization')
    : t('tools.json.actionOpenVisualization');
  return [
    ['format', t('tools.json.actionFormat'), formatJson, hasText, 'format'],
    ['compact', t('tools.json.actionMinifyCopy'), () => copyJson('minify'), hasText, 'format'],
    ['escape', t('tools.json.actionEscapeCopy'), () => copyJson('escape'), hasText, 'format'],
    ['uncomment', t('tools.json.actionUncomment'), removeComments, hasText, 'format'],
    ['fold-all', t('tools.json.actionFoldAll'), foldAll, true, 'view'],
    ['unfold-all', t('tools.json.actionUnfoldAll'), unfoldAll, true, 'view'],
    ['find', t('tools.json.actionFind'), () => editorRef.value?.openFind(), true, 'edit'],
    ['replace', t('tools.json.actionReplace'), () => editorRef.value?.openReplace(), true, 'edit'],
    ['visualization', visualizationLabel, toggleVisualization, true, 'view'],
    ['clear', t('tools.json.actionClear'), () => writeEditor(''), !!jsonDraft.text, 'edit'],
  ];
}

watch(
  () => props.action,
  (actionId) => {
    if (!actionId) return;
    const item = actions().find(([id]) => id === actionId);
    if (item && item[3] !== false) void item[2]();
  },
  { immediate: true },
);

function onRootKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) return;
  if (event.shiftKey && event.altKey && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    formatJson();
  }
}

onMounted(() => {
  if (!workspaceLayoutRef.value) return;
  updateWorkspaceWidth();
  if (typeof ResizeObserver !== 'undefined') {
    workspaceResizeObserver = new ResizeObserver(updateWorkspaceWidth);
    workspaceResizeObserver.observe(workspaceLayoutRef.value);
  }
});

onBeforeUnmount(() => {
  workspaceResizeObserver?.disconnect();
  workspaceResizeObserver = null;
  finishResize();
});
</script>

<template>
  <div class="json-editor-workspace" @keydown="onRootKeydown">
    <div
      ref="workspaceLayoutRef"
      class="json-editor-workspace__layout"
      :class="{ 'json-editor-workspace__layout--visualizing': visualizationOpen }"
      :style="{ '--json-editor-left-width': `${editorWidthPercent}%` }"
    >
      <section id="json-editor-input-pane" class="json-editor" :aria-label="t('tools.json')">
        <div class="json-editor__panes" :class="{ 'json-editor__panes--split': hasFilter }">
          <div class="json-editor__editor-cell">
            <MonacoCodeEditor
              ref="editorRef"
              v-model="jsonInput"
              language="json"
              :label="t('tools.json')"
              :word-wrap="false"
              :diagnostic="errorMarker"
              :placeholder="t('tools.json.placeholder')"
              @paste-text="handleEditorPaste"
              @format-request="formatJson"
            />
          </div>
          <div v-if="hasFilter" class="json-editor__result-cell">
            <MonacoCodeEditor
              :model-value="filterOutput"
              language="json"
              :label="t('tools.json.filterResultLabel')"
              :line-numbers="false"
              :folding="false"
              :word-wrap="false"
              read-only
            />
          </div>
        </div>

        <Transition name="json-status">
          <p
            v-if="statusMessage"
            class="json-editor__status"
            :class="`json-editor__status--${statusTone}`"
            :role="statusTone === 'error' ? 'alert' : 'status'"
          >
            {{ statusMessage }}
          </p>
        </Transition>

        <footer class="json-editor__footer">
          <div class="json-editor__filter" :aria-label="t('tools.json.filterGroupAria')">
            <span aria-hidden="true">this</span>
            <input
              v-model="filterExpression"
              type="text"
              :aria-label="t('tools.json.filterInputAria')"
              :placeholder="t('tools.json.filterPlaceholder')"
              autocomplete="off"
              spellcheck="false"
            />
          </div>

          <div class="json-editor__actions" :aria-label="t('tools.json.actionsAria')">
            <button
              type="button"
              class="json-editor__action"
              :data-tooltip="t('tools.json.tooltipFormat')"
              :aria-label="t('tools.json.actionFormat')"
              @click="formatJson"
            >
              <IconBraces :size="18" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="json-editor__action"
              :data-tooltip="t('tools.json.actionFoldAll')"
              :aria-label="t('tools.json.actionFoldAll')"
              @click="foldAll"
            >
              <IconArrowsMinimize :size="18" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="json-editor__action"
              :data-tooltip="t('tools.json.actionUnfoldAll')"
              :aria-label="t('tools.json.actionUnfoldAll')"
              @click="unfoldAll"
            >
              <IconArrowsMaximize :size="18" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="json-editor__action"
              :data-tooltip="t('tools.json.actionUncomment')"
              :aria-label="t('tools.json.actionUncomment')"
              @click="removeComments"
            >
              <IconMessageOff :size="18" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="json-editor__action"
              :data-tooltip="
                copiedAction === 'minify'
                  ? t('tools.json.copied')
                  : t('tools.json.actionMinifyCopy')
              "
              :aria-label="t('tools.json.actionMinifyCopy')"
              @click="copyJson('minify')"
            >
              <IconCheck
                v-if="copiedAction === 'minify'"
                :size="18"
                aria-hidden="true"
                class="copied-icon"
              />
              <IconCopy v-else :size="18" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="json-editor__action"
              :data-tooltip="
                copiedAction === 'escape'
                  ? t('tools.json.copied')
                  : t('tools.json.actionEscapeCopy')
              "
              :aria-label="t('tools.json.actionEscapeCopy')"
              @click="copyJson('escape')"
            >
              <IconCheck
                v-if="copiedAction === 'escape'"
                :size="18"
                aria-hidden="true"
                class="copied-icon"
              />
              <IconQuote v-else :size="18" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="json-editor__action"
              :data-tooltip="
                visualizationOpen
                  ? t('tools.json.actionCloseVisualization')
                  : t('tools.json.actionOpenVisualization')
              "
              :aria-label="
                visualizationOpen
                  ? t('tools.json.actionCloseVisualization')
                  : t('tools.json.actionOpenVisualization')
              "
              :aria-pressed="visualizationOpen"
              @click="toggleVisualization"
            >
              <IconChartDots3 :size="18" aria-hidden="true" />
            </button>
          </div>
        </footer>
      </section>

      <div
        v-if="visualizationOpen"
        class="json-editor-workspace__separator"
        :class="{ 'is-resizing': resizing }"
        role="separator"
        tabindex="0"
        :aria-label="t('tools.json.separatorAria')"
        aria-orientation="vertical"
        aria-controls="json-editor-input-pane json-visualization-pane"
        :aria-valuemin="Math.round(splitBounds.minimum)"
        :aria-valuemax="Math.round(splitBounds.maximum)"
        :aria-valuenow="Math.round(editorWidthPercent)"
        @keydown="handleSeparatorKeydown"
        @pointerdown.prevent="startResize"
        @lostpointercapture="stopResize"
      ></div>

      <div
        v-if="visualizationOpen"
        id="json-visualization-pane"
        class="json-editor-workspace__visualization"
      >
        <JsonGraph ref="visualizationRef" :source="jsonInput" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.json-editor-workspace {
  flex: 1;
  min-width: 0;
  min-height: 0;
  container-type: inline-size;
}
.json-editor-workspace__layout {
  height: 100%;
  min-width: 0;
  min-height: 0;
}
.json-editor-workspace__layout--visualizing {
  display: grid;
  overflow: hidden;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  grid-template-columns:
    clamp(280px, var(--json-editor-left-width), calc(100% - 329px)) 9px
    minmax(320px, 1fr);
  align-items: stretch;
  background: var(--surface);
}
.json-editor-workspace__layout--visualizing > .json-editor {
  min-height: 0;
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

.json-editor {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  background: var(--surface);
  flex-direction: column;
}

.json-editor__panes {
  display: grid;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr);
}
.json-editor__panes--split {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.json-editor__editor-cell {
  display: flex;
  min-width: 0;
  min-height: 0;
}
.json-editor__result-cell {
  display: flex;
  min-width: 0;
  min-height: 0;
  border-left: 1px solid var(--meowv-os-divider);
  background: color-mix(in srgb, var(--surface) 94%, var(--field));
}

.json-editor-workspace__separator {
  position: relative;
  z-index: 3;
  min-width: 0;
  outline: 0;
  cursor: col-resize;
  touch-action: none;
}
.json-editor-workspace__separator::before {
  position: absolute;
  inset-block: 0;
  left: 4px;
  width: 1px;
  background: var(--meowv-os-divider);
  content: '';
}
.json-editor-workspace__separator:is(:hover, :focus-visible)::before,
.json-editor-workspace__separator.is-resizing::before {
  left: 3px;
  width: 3px;
  background: var(--accent);
}
.json-editor-workspace__visualization {
  min-width: 0;
  min-height: 0;
}

.json-editor__footer {
  position: relative;
  z-index: 2;
  display: flex;
  flex: none;
  min-height: 44px;
  border-top: 1px solid var(--meowv-os-divider);
  background: color-mix(in srgb, var(--surface) 92%, var(--field));
  align-items: stretch;
  justify-content: space-between;
}
.json-editor__filter {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  align-items: stretch;
}
.json-editor__filter > span {
  display: inline-flex;
  padding: 0 10px;
  border-right: 1px solid var(--meowv-os-divider);
  align-items: center;
  background: var(--field);
  color: var(--text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  user-select: none;
}
.json-editor__filter input {
  width: 100%;
  min-width: 80px;
  padding: 0 12px !important;
  border: 0 !important;
  border-radius: 0 !important;
  outline: 0 !important;
  background: transparent !important;
  color: var(--text) !important;
  box-shadow: none !important;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
}
.json-editor__filter input::placeholder {
  color: var(--text-muted);
  opacity: 0.72;
}

.json-editor__actions {
  display: flex;
  flex: 0 0 auto;
  padding: 0 6px;
  border-left: 1px solid var(--meowv-os-divider);
  align-items: center;
  gap: 2px;
}
.json-editor__action {
  position: relative;
  display: inline-grid;
  width: 32px;
  height: 32px;
  min-height: 32px !important;
  padding: 0 !important;
  border: 0;
  border-radius: 7px;
  place-items: center;
  background: transparent !important;
  color: var(--text-muted) !important;
  cursor: pointer;
  transition:
    color 140ms ease,
    background 140ms ease;
}
.json-editor__action:hover,
.json-editor__action:focus-visible,
.json-editor__action[aria-pressed='true'] {
  color: var(--accent) !important;
  background: color-mix(in srgb, var(--accent) 11%, transparent) !important;
}
.json-editor__action[aria-pressed='true'] {
  background: color-mix(in srgb, var(--accent) 14%, transparent) !important;
}
.json-editor__action:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--accent) 50%, transparent);
  outline-offset: 1px;
}
.copied-icon {
  color: var(--meowv-os-success, var(--accent));
}
.json-editor__action::after {
  position: absolute;
  z-index: 30;
  right: 0;
  bottom: calc(100% + 8px);
  padding: 5px 8px;
  border-radius: 6px;
  background: rgb(28 30 34 / 94%);
  color: #fff;
  box-shadow: 0 4px 14px rgb(15 23 42 / 18%);
  content: attr(data-tooltip);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.2;
  opacity: 0;
  pointer-events: none;
  transform: translateY(2px);
  transition:
    opacity 140ms ease,
    transform 140ms ease;
  white-space: nowrap;
}
.json-editor__action:hover::after,
.json-editor__action:focus-visible::after {
  opacity: 1;
  transform: translateY(0);
}

.json-editor__status {
  position: absolute;
  z-index: 50;
  top: 12px;
  right: 12px;
  bottom: auto;
  max-width: min(480px, calc(100% - 24px));
  margin: 0;
  padding: 7px 11px;
  border: 1px solid
    color-mix(in srgb, var(--meowv-os-success, #4ea43c) 32%, var(--meowv-os-divider));
  border-radius: 8px;
  background: color-mix(in srgb, var(--meowv-os-success, #4ea43c) 12%, var(--surface));
  color: var(--meowv-os-success, #3d8431);
  box-shadow: 0 6px 20px rgb(15 23 42 / 16%);
  font-size: 12px;
  line-height: 1.5;
  cursor: default;
}
.json-editor__status--error {
  border-color: color-mix(in srgb, var(--meowv-os-danger) 36%, var(--meowv-os-divider));
  background: color-mix(in srgb, var(--meowv-os-danger) 12%, var(--surface));
  color: var(--meowv-os-danger);
}
.json-status-enter-active,
.json-status-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}
.json-status-enter-from,
.json-status-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@container (max-width: 760px) {
  .json-editor-workspace__layout--visualizing {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) minmax(260px, 0.85fr);
  }
  .json-editor-workspace__separator {
    display: none;
  }
  .json-editor-workspace__visualization {
    border-top: 1px solid var(--meowv-os-divider);
  }
}

@container (max-width: 620px) {
  .json-editor__panes--split {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }
  .json-editor__result-cell {
    border-top: 1px solid var(--meowv-os-divider);
    border-left: 0;
  }
  .json-editor__footer {
    flex-direction: column;
    min-height: 86px;
  }
  .json-editor__filter {
    min-height: 42px;
    border-bottom: 1px solid var(--meowv-os-divider);
  }
  .json-editor__actions {
    min-height: 42px;
    border-left: 0;
    justify-content: flex-end;
  }
}
</style>

<style>
body.json-editor-resizing {
  cursor: col-resize;
  user-select: none;
}
body.json-editor-resizing * {
  cursor: col-resize !important;
}
</style>
