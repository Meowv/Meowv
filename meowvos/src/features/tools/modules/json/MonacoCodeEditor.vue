<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { editor as MonacoEditor, IDisposable as MonacoDisposable } from 'monaco-editor';
import { activeLocale, defaultT } from '@/i18n';

type MonacoRuntime = typeof import('monaco-editor');
interface MonacoWorkerEnvironment {
  getWorker(moduleId: string, label: string): Worker;
}

// Monaco 本体与 worker 体积较大，只在真正打开 JSON 工具时异步加载一次
let monaco!: MonacoRuntime;
let monacoLoading: Promise<MonacoRuntime> | null = null;

function loadMonaco(): Promise<MonacoRuntime> {
  monacoLoading ??= (async () => {
    // 中文翻译资源必须在 Monaco 主库求值前写入 globalThis，内置菜单与查找/替换框才会使用中文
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
    scope.MonacoEnvironment ??= {
      getWorker: (_moduleId, label) => (label === 'json' ? new JsonWorker() : new EditorWorker()),
    };
    // 关闭内置严格 JSON 报错，改由外层 analyzeJson 提供支持 JSONC 的中文诊断标记
    jsonDefaults.setDiagnosticsOptions({
      validate: false,
      allowComments: true,
    });
    monaco = runtime;
    return runtime;
  })();
  return monacoLoading;
}

const model = defineModel<string>({ required: true });
const props = withDefaults(
  defineProps<{
    language?: string;
    readOnly?: boolean;
    wordWrap?: boolean;
    lineNumbers?: boolean;
    folding?: boolean;
    label: string;
    placeholder?: string;
    diagnostic?: { line: number; column: number; message: string } | null;
  }>(),
  {
    language: 'json',
    readOnly: false,
    wordWrap: false,
    lineNumbers: true,
    folding: true,
    placeholder: '',
    diagnostic: null,
  },
);
const emit = defineEmits<{
  'paste-text': [text: string, event: ClipboardEvent];
  'format-request': [];
}>();

const hostElement = ref<HTMLDivElement | null>(null);
let mountElement: HTMLDivElement | null = null;
let editor: MonacoEditor.IStandaloneCodeEditor | null = null;
let contentDisposable: MonacoDisposable | null = null;
let themeObserver: MutationObserver | null = null;
let mediaQuery: MediaQueryList | null = null;
let syncing = false;
const historyVersion = ref(0);

function isDarkMode(): boolean {
  return getComputedStyle(document.documentElement).colorScheme.includes('dark');
}

function resolveTheme(): string {
  return isDarkMode() ? 'meowv-json-dark' : 'meowv-json-light';
}

function registerThemes(runtime: MonacoRuntime): void {
  runtime.editor.defineTheme('meowv-json-light', {
    base: 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#ffffff00',
      'editorGutter.background': '#ffffff00',
      'editor.lineHighlightBackground': '#62b64410',
      'editorLineNumber.foreground': '#a4a9b2',
      'editorLineNumber.activeForeground': '#5d6675',
    },
  });
  runtime.editor.defineTheme('meowv-json-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#00000000',
      'editorGutter.background': '#00000000',
      'editor.lineHighlightBackground': '#ffffff10',
      'editorLineNumber.foreground': '#6c7482',
      'editorLineNumber.activeForeground': '#b4bcc8',
    },
  });
}

function applyMarkers() {
  if (!monaco || !editor) return;
  const target = editor.getModel();
  if (!target) return;
  const d = props.diagnostic;
  if (!d || props.readOnly) {
    monaco.editor.setModelMarkers(target, 'meowv-json', []);
    return;
  }
  const line = Math.min(Math.max(1, d.line), target.getLineCount());
  const maxCol = target.getLineMaxColumn(line);
  const col = Math.max(1, Math.min(maxCol, d.column));
  monaco.editor.setModelMarkers(target, 'meowv-json', [
    {
      severity: monaco.MarkerSeverity.Error,
      message: d.message,
      startLineNumber: line,
      startColumn: col,
      endLineNumber: line,
      endColumn: Math.min(maxCol, col + 1),
    },
  ]);
}

watch(() => props.diagnostic, applyMarkers, { deep: true });

function replaceText(next: string) {
  if (!editor) return;
  applyExternal(next);
  if (model.value !== next) model.value = next;
}

watch(model, (value) => {
  if (!editor || editor.getValue() === value) return;
  applyExternal(value);
});

function applyExternal(next: string) {
  if (!editor) return;
  const target = editor.getModel();
  if (!target || editor.getValue() === next) return;
  syncing = true;
  editor.pushUndoStop();
  editor.executeEdits('meowv-json-tool', [
    { range: target.getFullModelRange(), text: next, forceMoveMarkers: true },
  ]);
  editor.pushUndoStop();
  syncing = false;
  historyVersion.value++;
}

async function foldAll(): Promise<void> {
  await editor?.getAction('editor.foldAll')?.run();
}
async function unfoldAll(): Promise<void> {
  await editor?.getAction('editor.unfoldAll')?.run();
}
function focus(): void {
  editor?.focus();
}
function undo(): void {
  void editor?.getModel()?.undo();
  void nextTick(() => historyVersion.value++);
}
function redo(): void {
  void editor?.getModel()?.redo();
  void nextTick(() => historyVersion.value++);
}
function hasUndo(): boolean {
  void historyVersion.value;
  return !!editor?.getModel()?.canUndo();
}
function hasRedo(): boolean {
  void historyVersion.value;
  return !!editor?.getModel()?.canRedo();
}
function revealLine(line: number, column = 1): void {
  if (!editor) return;
  editor.revealLineInCenter(line);
  editor.setPosition({ lineNumber: line, column });
  editor.focus();
}

function handlePaste(event: ClipboardEvent): void {
  if (props.readOnly) return;
  const text = event.clipboardData?.getData('text/plain');
  if (!text) return;
  emit('paste-text', text, event);
  if (event.defaultPrevented) event.stopImmediatePropagation();
}

function onThemeChange() {
  if (monaco && editor) monaco.editor.setTheme(resolveTheme());
}

function openFind(): void {
  void editor?.getAction('actions.find')?.run();
  editor?.focus();
}
function openReplace(): void {
  void editor?.getAction('editor.action.startFindReplaceAction')?.run();
  editor?.focus();
}

defineExpose({
  foldAll,
  unfoldAll,
  focus,
  replaceText,
  undo,
  redo,
  hasUndo,
  hasRedo,
  revealLine,
  openFind,
  openReplace,
});

onMounted(async () => {
  let runtime: MonacoRuntime;
  try {
    runtime = await loadMonaco();
  } catch (error) {
    if (hostElement.value) {
      hostElement.value.textContent =
        error instanceof Error
          ? defaultT('tools.json.editorInitFailed', { message: error.message })
          : defaultT('tools.json.editorInitFailedGeneric');
    }
    return;
  }
  if (!hostElement.value) return;
  mountElement = hostElement.value;
  registerThemes(runtime);
  editor = runtime.editor.create(mountElement, {
    ariaLabel: props.label,
    automaticLayout: true,
    bracketPairColorization: { enabled: true },
    cursorBlinking: 'smooth',
    cursorSmoothCaretAnimation: 'on',
    fontFamily: '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace',
    fontLigatures: true,
    fontSize: 12,
    folding: props.folding,
    glyphMargin: props.folding,
    language: props.language,
    lineDecorationsWidth: props.lineNumbers ? 10 : 0,
    lineNumbers: props.lineNumbers ? 'on' : 'off',
    lineNumbersMinChars: props.lineNumbers ? 3 : 0,
    minimap: { enabled: false },
    padding: { bottom: 14, top: 10 },
    placeholder: props.placeholder,
    readOnly: props.readOnly,
    renderLineHighlight: 'line',
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    stickyScroll: { enabled: false },
    tabSize: 2,
    theme: resolveTheme(),
    value: model.value,
    wordWrap: props.wordWrap ? 'on' : 'off',
    wrappingIndent: 'indent',
    fixedOverflowWidgets: true,
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
  });
  editor.addAction({
    id: 'meowv-json-format',
    label: defaultT('tools.json.monacoFormatAction'),
    keybindings: [runtime.KeyMod.Shift | runtime.KeyMod.Alt | runtime.KeyCode.KeyF],
    run: () => emit('format-request'),
  });
  contentDisposable = editor.onDidChangeModelContent(() => {
    historyVersion.value++;
    if (syncing || !editor) return;
    model.value = editor.getValue();
  });
  mountElement.addEventListener('paste', handlePaste, true);
  themeObserver = new MutationObserver(onThemeChange);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-meowv-os-appearance'],
  });
  if (typeof matchMedia === 'function') {
    mediaQuery = matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener('change', onThemeChange);
  }
  applyMarkers();
});

watch(
  () => props.wordWrap,
  (enabled) => editor?.updateOptions({ wordWrap: enabled ? 'on' : 'off' }),
);
watch(
  () => props.readOnly,
  (readOnly) => editor?.updateOptions({ readOnly }),
);
watch(
  () => props.placeholder,
  (placeholder) => editor?.updateOptions({ placeholder }),
);

onBeforeUnmount(() => {
  mountElement?.removeEventListener('paste', handlePaste, true);
  contentDisposable?.dispose();
  editor?.dispose();
  themeObserver?.disconnect();
  mediaQuery?.removeEventListener('change', onThemeChange);
  mountElement = null;
  contentDisposable = null;
  editor = null;
  themeObserver = null;
});
</script>

<template>
  <div ref="hostElement" class="monaco-host" :class="{ 'monaco-host--readonly': readOnly }" />
</template>

<style scoped>
.monaco-host {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 180px;
  flex: 1;
  overflow: hidden;
  background: var(--surface);
}
.monaco-host :deep(.monaco-editor),
.monaco-host :deep(.overflow-guard) {
  border-radius: 0;
}
</style>
