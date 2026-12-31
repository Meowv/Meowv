<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type {
  editor as MonacoEditor,
  IDisposable as MonacoDisposable,
  IRange,
} from 'monaco-editor';
import { analyzeJson } from '../../shared/json';
import { activeLocale, defaultT } from '@/i18n';

type MonacoRuntime = typeof import('monaco-editor');

interface MonacoWorkerEnvironment {
  getWorker?(moduleId: string, label: string): Worker | Promise<Worker>;
}

interface DiffRange {
  original: IRange;
  modified: IRange;
}

const props = withDefaults(
  defineProps<{
    language?: 'plaintext' | 'json';
    granularity?: 'line' | 'word' | 'character';
    ignoreCase?: boolean;
    ignoreWhitespace?: boolean;
    ignoreBlankLines?: boolean;
    ignoreTrimWhitespace?: boolean;
    renderSideBySide?: boolean;
  }>(),
  {
    language: 'plaintext',
    granularity: 'line',
    ignoreCase: false,
    ignoreWhitespace: false,
    ignoreBlankLines: false,
    ignoreTrimWhitespace: false,
    renderSideBySide: true,
  },
);

const original = defineModel<string>('original', { required: true });
const modified = defineModel<string>('modified', { required: true });
const loadFailed = ref(false);

// Monaco 本体与 worker 体积较大，只在真正打开对比工具时异步加载一次；与 JSON 工具共用 worker 链。
let monaco!: MonacoRuntime;
let monacoLoading: Promise<MonacoRuntime> | null = null;

function loadMonaco(): Promise<MonacoRuntime> {
  monacoLoading ??= (async () => {
    // 中文翻译资源必须在 Monaco 主库求值前写入 globalThis
    if (activeLocale.value === 'zh') await import('monaco-editor/nls/lang/zh-cn.js');
    const [runtime, { default: EditorWorker }, { default: JsonWorker }, { jsonDefaults }] =
      await Promise.all([
        import('monaco-editor'),
        import('monaco-editor/editor/editor.worker.js?worker'),
        import('monaco-editor/languages/features/json/json.worker.js?worker'),
        import('monaco-editor/languages/features/json/register.js'),
      ]);
    const scope = globalThis as typeof globalThis & {
      MonacoEnvironment?: MonacoWorkerEnvironment;
    };
    const existing = scope.MonacoEnvironment;
    const existingGetWorker = existing?.getWorker?.bind(existing);
    scope.MonacoEnvironment = {
      ...existing,
      getWorker: (moduleId, label) => {
        if (label === 'json') return new JsonWorker();
        if (existingGetWorker) return existingGetWorker(moduleId, label);
        return new EditorWorker();
      },
    };
    // 关闭内置严格 JSON 校验，改由外层 analyzeJson 提供支持 JSONC 的中文诊断
    jsonDefaults.setDiagnosticsOptions({ validate: false, allowComments: true });
    monaco = runtime;
    return runtime;
  })();
  return monacoLoading;
}

const hostElement = ref<HTMLDivElement | null>(null);
let mountElement: HTMLDivElement | null = null;
let editor: MonacoEditor.IStandaloneDiffEditor | null = null;
let originalModel: MonacoEditor.ITextModel | null = null;
let modifiedModel: MonacoEditor.ITextModel | null = null;
let originalDisposable: MonacoDisposable | null = null;
let modifiedDisposable: MonacoDisposable | null = null;
let themeObserver: MutationObserver | null = null;
let mediaQuery: MediaQueryList | null = null;
let originalDecorations: MonacoEditor.IEditorDecorationsCollection | null = null;
let modifiedDecorations: MonacoEditor.IEditorDecorationsCollection | null = null;
let customDifferences: DiffRange[] = [];
let decorationTimer: ReturnType<typeof setTimeout> | null = null;
let syncing = false;

interface VisualToken {
  key: string;
  start: number;
  end: number;
}

const MAX_VISUAL_LCS_CELLS = 500_000;

function isDarkMode(): boolean {
  return getComputedStyle(document.documentElement).colorScheme.includes('dark');
}

function resolveTheme(): string {
  return isDarkMode() ? 'meowv-diff-dark' : 'meowv-diff-light';
}

function registerThemes(runtime: MonacoRuntime): void {
  runtime.editor.defineTheme('meowv-diff-light', {
    base: 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#ffffff00',
      'editorGutter.background': '#00000000',
      'editor.lineHighlightBackground': '#62b64410',
      'diffEditor.insertedTextBackground': '#b7e4a466',
      'diffEditor.removedTextBackground': '#ffb4ad66',
      'diffEditor.insertedLineBackground': '#5a960012',
      'diffEditor.removedLineBackground': '#ef444412',
      'diffEditorGutter.insertedLineBackground': '#5a960055',
      'diffEditorGutter.removedLineBackground': '#ef444455',
      'diffEditorOverview.insertedForeground': '#5a960099',
      'diffEditorOverview.removedForeground': '#ef444499',
    },
  });
  runtime.editor.defineTheme('meowv-diff-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editor.lineHighlightBackground': '#ffffff10',
      'diffEditor.insertedTextBackground': '#347a3f70',
      'diffEditor.removedTextBackground': '#9b3d3d70',
      'diffEditor.insertedLineBackground': '#2ecc7118',
      'diffEditor.removedLineBackground': '#ef44441c',
      'diffEditorGutter.insertedLineBackground': '#5a960077',
      'diffEditorGutter.removedLineBackground': '#ef444477',
      'diffEditorOverview.insertedForeground': '#5a9600bb',
      'diffEditorOverview.removedForeground': '#ef4444bb',
    },
  });
}

function refreshTheme(): void {
  if (!monaco || !editor) return;
  monaco.editor.setTheme(resolveTheme());
}

function applyJsonMarkers(): void {
  if (!monaco || !originalModel || !modifiedModel) return;
  for (const model of [originalModel, modifiedModel]) {
    const markers =
      props.language === 'json'
        ? (() => {
            const diag = analyzeJson(model.getValue(), false);
            if (diag.ok || !model.getValue().trim()) return [];
            const startLine = Math.min(Math.max(1, diag.line), model.getLineCount());
            const maxColumn = model.getLineMaxColumn(startLine);
            const startColumn = Math.min(Math.max(1, diag.column), maxColumn);
            return [
              {
                severity: monaco.MarkerSeverity.Error,
                message: defaultT('tools.text-json-diff.errorPosition', {
                  line: startLine,
                  column: startColumn,
                  reason: diag.reason,
                }),
                startLineNumber: startLine,
                startColumn,
                endLineNumber: startLine,
                endColumn: Math.max(startColumn + 1, maxColumn),
              },
            ];
          })()
        : [];
    monaco.editor.setModelMarkers(model, 'meowv-diff-json', markers);
  }
}

function visualTokens(value: string): VisualToken[] {
  const result: VisualToken[] = [];
  const blankLineSpans: Array<{ start: number; end: number }> = [];
  if (props.ignoreBlankLines) {
    let lineStart = 0;
    while (lineStart <= value.length) {
      const newline = value.indexOf('\n', lineStart);
      const lineEnd = newline === -1 ? value.length : newline;
      if (value.slice(lineStart, lineEnd).trim() === '') {
        blankLineSpans.push({ start: lineStart, end: newline === -1 ? lineEnd : lineEnd + 1 });
      }
      if (newline === -1) break;
      lineStart = newline + 1;
    }
  }
  const pattern =
    props.granularity === 'line'
      ? /.*(?:\n|$)/g
      : props.granularity === 'word'
        ? /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu
        : /[\s\S]/gu;
  let blankLineIndex = 0;
  for (const match of value.matchAll(pattern)) {
    const raw = match[0];
    if (!raw) continue;
    const end = match.index + raw.length;
    while (blankLineSpans[blankLineIndex]?.end <= match.index) blankLineIndex += 1;
    const blankLine = blankLineSpans[blankLineIndex];
    if (blankLine && match.index >= blankLine.start && end <= blankLine.end) continue;
    if (props.granularity !== 'line' && props.ignoreWhitespace && /^\s+$/.test(raw)) continue;
    let key = props.ignoreWhitespace ? raw.replace(/\s+/g, ' ').trim() : raw;
    if (props.ignoreCase) key = key.toLocaleLowerCase();
    result.push({ key, start: match.index, end });
  }
  return result;
}

function rangeFromOffsets(model: MonacoEditor.ITextModel, start: number, end: number): IRange {
  const from = model.getPositionAt(start);
  const to = model.getPositionAt(Math.max(start, end));
  return {
    startLineNumber: from.lineNumber,
    startColumn: from.column,
    endLineNumber: to.lineNumber,
    endColumn: to.column,
  };
}

function wholeLineRange(model: MonacoEditor.ITextModel, start: number, end: number): IRange {
  const startLine = model.getPositionAt(start).lineNumber;
  const endLine = model.getPositionAt(Math.max(start, end - 1)).lineNumber;
  return {
    startLineNumber: startLine,
    startColumn: 1,
    endLineNumber: endLine,
    endColumn: model.getLineMaxColumn(endLine),
  };
}

function windowedLineDifferences(left: VisualToken[], right: VisualToken[]): DiffRange[] {
  if (!originalModel || !modifiedModel) return [];
  const result: DiffRange[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i]!.key === right[j]!.key) {
      i += 1;
      j += 1;
      continue;
    }
    const leftStart = i;
    const rightStart = j;
    let anchor: { left: number; right: number; distance: number } | null = null;
    const leftEnd = Math.min(left.length, i + 97);
    const rightEnd = Math.min(right.length, j + 97);
    for (let candidateLeft = i; candidateLeft < leftEnd; candidateLeft += 1) {
      for (let candidateRight = j; candidateRight < rightEnd; candidateRight += 1) {
        if (candidateLeft === i && candidateRight === j) continue;
        if (left[candidateLeft]!.key !== right[candidateRight]!.key) continue;
        const distance = candidateLeft - i + (candidateRight - j);
        if (!anchor || distance < anchor.distance) {
          anchor = { left: candidateLeft, right: candidateRight, distance };
        }
      }
    }
    i = anchor?.left ?? left.length;
    j = anchor?.right ?? right.length;
    const leftOffset = left[leftStart]?.start ?? left.at(-1)?.end ?? 0;
    const rightOffset = right[rightStart]?.start ?? right.at(-1)?.end ?? 0;
    result.push({
      original:
        i > leftStart
          ? wholeLineRange(originalModel, leftOffset, left[i - 1]!.end)
          : rangeFromOffsets(originalModel, leftOffset, leftOffset),
      modified:
        j > rightStart
          ? wholeLineRange(modifiedModel, rightOffset, right[j - 1]!.end)
          : rangeFromOffsets(modifiedModel, rightOffset, rightOffset),
    });
  }
  return result;
}

function visualDifferences(): DiffRange[] {
  if (!originalModel || !modifiedModel || props.language !== 'plaintext') return [];
  const left = visualTokens(originalModel.getValue());
  const right = visualTokens(modifiedModel.getValue());
  if ((left.length + 1) * (right.length + 1) > MAX_VISUAL_LCS_CELLS) {
    return windowedLineDifferences(
      visualTokensByLine(originalModel.getValue()),
      visualTokensByLine(modifiedModel.getValue()),
    );
  }

  const columns = right.length + 1;
  const table = new Uint32Array((left.length + 1) * columns);
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      table[i * columns + j] =
        left[i]!.key === right[j]!.key
          ? table[(i + 1) * columns + j + 1]! + 1
          : Math.max(table[(i + 1) * columns + j]!, table[i * columns + j + 1]!);
    }
  }
  const result: DiffRange[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i]!.key === right[j]!.key) {
      i += 1;
      j += 1;
      continue;
    }
    const leftStart = i;
    const rightStart = j;
    while (i < left.length || j < right.length) {
      if (i < left.length && j < right.length && left[i]!.key === right[j]!.key) break;
      if (
        j >= right.length ||
        (i < left.length && table[(i + 1) * columns + j]! >= table[i * columns + j + 1]!)
      )
        i += 1;
      else j += 1;
    }
    const leftOffset = left[leftStart]?.start ?? left.at(-1)?.end ?? 0;
    const rightOffset = right[rightStart]?.start ?? right.at(-1)?.end ?? 0;
    result.push({
      original:
        props.granularity === 'line' && i > leftStart
          ? wholeLineRange(originalModel, leftOffset, left[i - 1]!.end)
          : rangeFromOffsets(originalModel, leftOffset, left[i - 1]?.end ?? leftOffset),
      modified:
        props.granularity === 'line' && j > rightStart
          ? wholeLineRange(modifiedModel, rightOffset, right[j - 1]!.end)
          : rangeFromOffsets(modifiedModel, rightOffset, right[j - 1]?.end ?? rightOffset),
    });
  }
  return result;
}

/** 超限回退按行对齐，避免超大文本 LCS 卡死。 */
function visualTokensByLine(value: string): VisualToken[] {
  const result: VisualToken[] = [];
  let offset = 0;
  for (const part of value.split(/(?<=\n)/)) {
    if (!part) continue;
    result.push({
      key: props.ignoreCase ? part.toLocaleLowerCase() : part,
      start: offset,
      end: offset + part.length,
    });
    offset += part.length;
  }
  return result;
}

function refreshDecorations(): void {
  if (!originalDecorations || !modifiedDecorations) return;
  customDifferences = visualDifferences();
  const makeDecorations = (side: 'original' | 'modified') =>
    customDifferences.map((difference) => ({
      range: difference[side] as IRange,
      options: {
        className: `meowv-custom-diff-line meowv-custom-diff-line-${side}`,
        inlineClassName:
          props.granularity === 'line' ? undefined : `meowv-custom-diff-text-${side}`,
        isWholeLine: props.granularity === 'line',
      },
    }));
  originalDecorations.set(makeDecorations('original'));
  modifiedDecorations.set(makeDecorations('modified'));
}

function scheduleDecorations(): void {
  if (decorationTimer) clearTimeout(decorationTimer);
  decorationTimer = setTimeout(() => {
    refreshDecorations();
    refreshOverviewRuler();
    applyJsonMarkers();
  }, 150);
}

function refreshOverviewRuler(): void {
  if (!editor) return;
  editor.updateOptions({
    renderOverviewRuler: Boolean(
      originalModel?.getValue().trim() && modifiedModel?.getValue().trim(),
    ),
  });
}

function applyExternal(
  model: MonacoEditor.ITextModel,
  next: string,
  editorInstance: MonacoEditor.IStandaloneCodeEditor,
): void {
  if (model.getValue() === next) return;
  const selections = editorInstance.getSelections();
  syncing = true;
  model.pushStackElement();
  model.pushEditOperations(
    selections,
    [{ range: model.getFullModelRange(), text: next, forceMoveMarkers: true }],
    () => selections,
  );
  model.pushStackElement();
  syncing = false;
}

watch(original, (value) => {
  if (!originalModel || syncing || originalModel.getValue() === value) return;
  applyExternal(originalModel, value, editor!.getOriginalEditor());
  scheduleDecorations();
  refreshOverviewRuler();
  applyJsonMarkers();
});
watch(modified, (value) => {
  if (!modifiedModel || syncing || modifiedModel.getValue() === value) return;
  applyExternal(modifiedModel, value, editor!.getModifiedEditor());
  scheduleDecorations();
  refreshOverviewRuler();
  applyJsonMarkers();
});

watch(
  () => props.language,
  (language) => {
    if (!monaco) return;
    if (originalModel) monaco.editor.setModelLanguage(originalModel, language);
    if (modifiedModel) monaco.editor.setModelLanguage(modifiedModel, language);
    refreshDecorations();
    applyJsonMarkers();
    refreshOverviewRuler();
  },
);
watch(
  () => [props.granularity, props.ignoreCase, props.ignoreWhitespace, props.ignoreBlankLines],
  () => {
    refreshDecorations();
    scheduleDecorations();
  },
);
watch(
  () => props.ignoreTrimWhitespace,
  (value) => editor?.updateOptions({ ignoreTrimWhitespace: value }),
);
watch(
  () => props.renderSideBySide,
  (value) => editor?.updateOptions({ renderSideBySide: value }),
);

function reveal(originalLine: number, modifiedLine: number): void {
  if (!editor) return;
  const originalEditor = editor.getOriginalEditor();
  const modifiedEditor = editor.getModifiedEditor();
  originalEditor.revealLineInCenter(Math.max(1, originalLine));
  modifiedEditor.revealLineInCenter(Math.max(1, modifiedLine));
  modifiedEditor.setPosition({ lineNumber: Math.max(1, modifiedLine), column: 1 });
  modifiedEditor.focus();
}

function focus(): void {
  editor?.getModifiedEditor().focus();
}

defineExpose({ reveal, focus });

onMounted(async () => {
  if (!hostElement.value) return;
  mountElement = hostElement.value;
  let runtime: MonacoRuntime;
  try {
    runtime = await loadMonaco();
  } catch {
    loadFailed.value = true;
    return;
  }
  // 异步加载期间组件可能已卸载
  if (!mountElement || !mountElement.isConnected) return;

  registerThemes(runtime);
  originalModel = runtime.editor.createModel(original.value, props.language);
  modifiedModel = runtime.editor.createModel(modified.value, props.language);
  editor = runtime.editor.createDiffEditor(mountElement, {
    ariaLabel: defaultT('tools.text-json-diff.diffAria'),
    automaticLayout: true,
    diffAlgorithm: 'advanced',
    enableSplitViewResizing: true,
    fontFamily: '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace',
    fontLigatures: true,
    fontSize: 12,
    ignoreTrimWhitespace: props.ignoreTrimWhitespace,
    lineNumbersMinChars: 3,
    minimap: { enabled: false },
    originalAriaLabel: defaultT('tools.text-json-diff.originalLabel'),
    originalEditable: true,
    padding: { top: 10, bottom: 12 },
    renderMarginRevertIcon: false,
    renderOverviewRuler: Boolean(original.value.trim() && modified.value.trim()),
    renderSideBySide: props.renderSideBySide,
    renderSideBySideInlineBreakpoint: 560,
    scrollBeyondLastLine: false,
    stickyScroll: { enabled: false },
    theme: resolveTheme(),
    useInlineViewWhenSpaceIsLimited: true,
  });
  editor.setModel({ original: originalModel, modified: modifiedModel });
  originalDecorations = editor.getOriginalEditor().createDecorationsCollection();
  modifiedDecorations = editor.getModifiedEditor().createDecorationsCollection();
  originalDisposable = originalModel.onDidChangeContent(() => {
    if (!syncing) original.value = originalModel!.getValue();
    scheduleDecorations();
    refreshOverviewRuler();
  });
  modifiedDisposable = modifiedModel.onDidChangeContent(() => {
    if (!syncing) modified.value = modifiedModel!.getValue();
    scheduleDecorations();
    refreshOverviewRuler();
  });
  themeObserver = new MutationObserver(refreshTheme);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-meowv-os-appearance'],
  });
  if (typeof matchMedia === 'function') {
    mediaQuery = matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener('change', refreshTheme);
  }
  refreshDecorations();
  applyJsonMarkers();
});

onBeforeUnmount(() => {
  if (decorationTimer) clearTimeout(decorationTimer);
  originalDecorations?.clear();
  modifiedDecorations?.clear();
  originalDisposable?.dispose();
  modifiedDisposable?.dispose();
  editor?.dispose();
  originalModel?.dispose();
  modifiedModel?.dispose();
  themeObserver?.disconnect();
  mediaQuery?.removeEventListener('change', refreshTheme);
  mountElement = null;
  editor = null;
});
</script>

<template>
  <div class="text-diff-editor-wrap">
    <div
      ref="hostElement"
      class="text-diff-editor"
      :class="{
        'uses-custom-diff': language === 'plaintext',
        'uses-native-inline':
          language === 'plaintext' &&
          granularity === 'line' &&
          !ignoreCase &&
          !ignoreWhitespace &&
          !ignoreBlankLines,
      }"
    ></div>
    <p v-if="loadFailed" class="text-diff-editor__fallback">
      {{ defaultT('tools.text-json-diff.diffInitFailed') }}
    </p>
  </div>
</template>

<style scoped>
.text-diff-editor-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.text-diff-editor {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
}
.text-diff-editor :deep(.monaco-editor),
.text-diff-editor :deep(.overflow-guard) {
  border-radius: 0;
}
.text-diff-editor__fallback {
  position: absolute;
  inset: 0;
  display: grid;
  margin: 0;
  padding: 20px;
  place-items: center;
  color: var(--meowv-os-danger);
  font-size: 12px;
  text-align: center;
}

.uses-custom-diff :deep(.monaco-editor) {
  --vscode-diffEditor-insertedLineBackground: transparent;
  --vscode-diffEditor-removedLineBackground: transparent;
}
.uses-custom-diff:not(.uses-native-inline) :deep(.monaco-editor) {
  --vscode-diffEditor-insertedTextBackground: transparent;
  --vscode-diffEditor-removedTextBackground: transparent;
}
.uses-custom-diff :deep(.meowv-custom-diff-line-original) {
  background: light-dark(rgb(239 68 68 / 11%), rgb(239 68 68 / 18%));
}
.uses-custom-diff :deep(.meowv-custom-diff-line-modified) {
  background: light-dark(rgb(90 150 0 / 11%), rgb(90 150 0 / 20%));
}
.uses-custom-diff :deep(.meowv-custom-diff-text-original) {
  background: light-dark(rgb(239 68 68 / 28%), rgb(239 68 68 / 38%));
}
.uses-custom-diff :deep(.meowv-custom-diff-text-modified) {
  background: light-dark(rgb(90 150 0 / 28%), rgb(90 150 0 / 38%));
}
</style>
