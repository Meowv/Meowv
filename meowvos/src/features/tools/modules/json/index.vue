<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { parse, stringify } from 'lossless-json';
import CodeArea from '../../components/CodeArea.vue';
import ImportFiles from '../../components/ImportFiles.vue';
import JsonNode from './JsonNode.vue';
import {
  describeJsonError,
  evaluatePath,
  format,
  looksLikeYaml,
  offsetToLineCol,
  uncomment,
  xmlToJson,
  yamlToJson,
} from '../../shared/json';
import { download } from '../../shared/files';
import ToolActionMenu from '../../components/ToolActionMenu.vue';
import ToolSplitView from '../../components/ToolSplitView.vue';
import { useFileCommands, useToolCommands, type Action } from '../../session/commands';
import { useTextImport } from '../../shared/useTextImport';
import { useCopy } from '../../shared/useCopy';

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
jsonDraft.view ??= 'edit';

const status = ref(''),
  notice = ref(''),
  busy = ref(false),
  tree = shallowRef<unknown>(),
  treeReady = ref(false),
  expandToken = ref(0),
  expandOpen = ref(true),
  treeFilter = ref(''),
  cursor = ref({ line: 1, column: 1 });
const past = shallowRef<string[]>([]),
  future = shallowRef<string[]>([]);
const codeArea = ref<InstanceType<typeof CodeArea>>();
const { copy: write, status: copyStatus, fallback, manual, reset } = useCopy();

watch(
  () => [jsonDraft.text, jsonDraft.view],
  () => emit('dirty', !!jsonDraft.text),
);

watch(() => jsonDraft.text, reset, { flush: 'sync' });
async function copy(value: string) {
  notice.value = '';
  status.value = '';
  return write(value);
}
function pushHistory() {
  past.value = [...past.value.slice(-39), jsonDraft.text];
  future.value = [];
}
function undo() {
  const prev = past.value.at(-1);
  if (prev === undefined) return;
  future.value = [...future.value, jsonDraft.text];
  past.value = past.value.slice(0, -1);
  jsonDraft.text = prev;
  status.value = '';
}
function redo() {
  const next = future.value.at(-1);
  if (next === undefined) return;
  past.value = [...past.value, jsonDraft.text];
  future.value = future.value.slice(0, -1);
  jsonDraft.text = next;
  status.value = '';
}
const historyAdapter = {
  undo,
  redo,
  past: shallowRef<unknown[]>(past.value),
  future: shallowRef<unknown[]>(future.value),
};
watch(past, (list) => (historyAdapter.past.value = list));
watch(future, (list) => (historyAdapter.future.value = list));

function applyTransform(fn: (text: string) => string, label: string) {
  try {
    const next = fn(jsonDraft.text);
    if (next !== jsonDraft.text) {
      pushHistory();
      jsonDraft.text = next;
      treeReady.value = false;
      tree.value = undefined;
      emit('dirty', true);
    }
    track(label);
    status.value = `✓ 已${label}`;
  } catch (error) {
    status.value = describeJsonError(jsonDraft.text, error);
  }
}
function formatText(compact = false) {
  applyTransform((text) => format(text, compact, '', false), compact ? '压缩' : '格式化');
}
function stripOnlyComments() {
  applyTransform((text) => uncomment(text, false).trim(), '去除注释');
}
function sortAndFormat() {
  applyTransform((text) => format(text, false, '', true), '排序');
}
function escapedCopy() {
  try {
    return format(jsonDraft.text, true);
  } catch {
    return null;
  }
}
async function copyCompact() {
  const compact = escapedCopy();
  if (compact === null) {
    status.value = 'JSON 无法解析，未复制';
    return;
  }
  await copy(compact);
}
async function copyEscaped() {
  try {
    await copy(JSON.stringify(format(jsonDraft.text, true))!);
  } catch (error) {
    status.value = describeJsonError(jsonDraft.text, error);
  }
}

function toggleTree() {
  if (jsonDraft.view === 'tree') {
    jsonDraft.view = 'edit';
    return;
  }
  try {
    tree.value = parse(uncomment(jsonDraft.text));
    treeReady.value = true;
    jsonDraft.view = 'tree';
    status.value = '';
  } catch (error) {
    status.value = describeJsonError(jsonDraft.text, error);
    jsonDraft.view = 'edit';
  }
}
watch(
  () => jsonDraft.text,
  () => {
    treeReady.value = false;
    jsonDraft.view = 'edit';
    status.value = '';
    notice.value = '';
  },
  { flush: 'sync' },
);

function exportJson() {
  if (!jsonDraft.text.trim()) return;
  let body = jsonDraft.text;
  try {
    body = format(jsonDraft.text, false);
  } catch {
    // 保留原文导出，方便修复坏档
  }
  download(new Blob([body], { type: 'application/json;charset=utf-8' }), 'data.json');
  status.value = '已导出 data.json';
}
useFileCommands(props, busy, () => !!jsonDraft.text.trim(), exportJson, historyAdapter);

const openFiles = useTextImport(
  () => jsonDraft.text,
  () => props.shown,
  status,
  (raw, file) => {
    notice.value = '';
    reset();
    pushHistory();
    if (/\.ya?ml$/i.test(file.name)) {
      try {
        jsonDraft.text = yamlToJson(raw);
        status.value = `已将 YAML 文件 ${file.name} 转为 JSON`;
      } catch (error) {
        jsonDraft.text = raw;
        status.value = error instanceof Error ? error.message : String(error);
      }
    } else {
      jsonDraft.text = raw;
      status.value = `已打开 ${file.name}`;
    }
    tree.value = undefined;
    treeReady.value = false;
    emit('dirty', true);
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

function convertXmlNow(text?: string) {
  const source = text ?? jsonDraft.text;
  try {
    const converted = stringify(xmlToJson(source), null, 2)!;
    pushHistory();
    jsonDraft.text = converted;
    tree.value = undefined;
    treeReady.value = false;
    status.value = '已从 XML 转换为 JSON（属性为 @name）';
    return true;
  } catch (error) {
    if (text === undefined) status.value = error instanceof Error ? error.message : String(error);
    return false;
  }
}
function convertYamlNow(text?: string) {
  try {
    const converted = yamlToJson(text ?? jsonDraft.text);
    pushHistory();
    jsonDraft.text = converted;
    tree.value = undefined;
    treeReady.value = false;
    status.value = '已从 YAML 转换为 JSON';
    return true;
  } catch (error) {
    if (text === undefined) status.value = error instanceof Error ? error.message : String(error);
    return false;
  }
}
function insertRawPaste(e: ClipboardEvent, text: string) {
  pushHistory();
  const target = e.target as HTMLTextAreaElement | null;
  const start = target?.selectionStart ?? jsonDraft.text.length;
  const end = target?.selectionEnd ?? start;
  jsonDraft.text = jsonDraft.text.slice(0, start) + text + jsonDraft.text.slice(end);
}
function onPaste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text/plain');
  if (!text) return;
  const trimmed = text.trim();
  if (trimmed.startsWith('<')) {
    e.preventDefault();
    if (!convertXmlNow(text)) insertRawPaste(e, text);
    return;
  }
  if (looksLikeYaml(text)) {
    e.preventDefault();
    if (!convertYamlNow(text)) insertRawPaste(e, text);
  }
}

// 解析状态与错误定位
const diagnostics = shallowRef<{ ok: boolean; message: string; line: number; column: number }>({
  ok: true,
  message: '',
  line: 1,
  column: 1,
});
let diagTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => jsonDraft.text,
  (text) => {
    clearTimeout(diagTimer);
    diagnostics.value = {
      ok: true,
      message: text.trim() ? '正在解析' : '等待输入',
      line: 1,
      column: 1,
    };
    diagTimer = setTimeout(() => {
      if (!text.trim()) {
        diagnostics.value = { ok: true, message: '等待输入', line: 1, column: 1 };
        return;
      }
      try {
        parse(uncomment(text));
        diagnostics.value = { ok: true, message: 'JSON 有效', line: 1, column: 1 };
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error);
        const pos = raw.match(/position\s+(\d+)/i);
        const lc = pos ? offsetToLineCol(text, Number(pos[1])) : { line: 1, column: 1 };
        diagnostics.value = {
          ok: false,
          message: describeJsonError(text, error),
          line: lc.line,
          column: lc.column,
        };
      }
    }, 220);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(diagTimer));

// 路径过滤双栏：实时预览，不覆盖原文
const pathResult = shallowRef<{ text: string; error: string }>({ text: '', error: '' });
let pathTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => [jsonDraft.path, jsonDraft.text],
  () => {
    clearTimeout(pathTimer);
    pathTimer = setTimeout(() => {
      if (!jsonDraft.path.trim()) {
        pathResult.value = { text: '', error: '' };
        return;
      }
      try {
        const result = evaluatePath(jsonDraft.text, jsonDraft.path);
        pathResult.value = result.found
          ? { text: result.text, error: '' }
          : { text: '', error: '路径不存在（支持 $.items[0]、["a.b"] 等写法）' };
      } catch (error) {
        pathResult.value = {
          text: '',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }, 180);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(pathTimer));

function expandTree(open: boolean) {
  expandOpen.value = open;
  expandToken.value++;
}
const bytesText = computed(() => `${(new Blob([jsonDraft.text]).size / 1024).toFixed(1)} KB`);
const pathOpen = ref(false),
  finding = ref(false),
  needle = ref(''),
  replacement = ref(''),
  picker = ref<InstanceType<typeof ImportFiles>>();
const content = computed(() => !!jsonDraft.text.trim());
const copies = (): Action[] => [
  ['copy-source', '复制原文', () => copy(jsonDraft.text), content.value],
  ['copy-compact', '压缩复制', copyCompact, content.value],
  ['copy-escaped', '转义复制', copyEscaped, content.value],
];
const more = (): Action[] => [
  ['uncomment', '去除注释', stripOnlyComments, content.value],
  ['yaml', 'YAML 转 JSON', () => convertYamlNow(), content.value],
  ['xml', 'XML 转 JSON', () => convertXmlNow(), content.value],
  ['path', '路径筛选', () => (pathOpen.value = !pathOpen.value)],
  [
    'find',
    '查找与替换',
    () => {
      jsonDraft.view = 'edit';
      finding.value = !finding.value;
    },
  ],
  [
    'clear',
    '清空内容',
    () => {
      pushHistory();
      jsonDraft.text = '';
    },
    content.value,
    'edit',
  ],
];
const actions = (): Action[] => [
  ['format', '格式化', () => formatText(), content.value],
  ['compact', '压缩', () => formatText(true), content.value],
  ['sort', '排序', sortAndFormat, content.value],
  ...more(),
  ...copies(),
  ['open', '打开文件', () => picker.value?.open(), true, 'file'],
];
const track = useToolCommands(props, actions);
function find() {
  notice.value = codeArea.value?.findText(needle.value) ? '' : '未找到匹配内容';
}
watch(
  () => props.action,
  (a) => {
    if (a && content.value) actions().find(([id]) => id === a)?.[2]();
  },
  { immediate: true },
);
if (jsonDraft.view === 'tree') {
  jsonDraft.view = 'edit';
  toggleTree();
}
</script>

<template>
  <div class="bar" style="flex: none">
    <div class="seg" role="group" aria-label="JSON 视图">
      <button
        type="button"
        :aria-pressed="props.draft.view === 'edit'"
        @click="props.draft.view === 'tree' ? toggleTree() : undefined"
      >
        编辑
      </button>
      <button type="button" :aria-pressed="props.draft.view === 'tree'" @click="toggleTree">
        {{ props.draft.view === 'tree' ? '返回编辑' : '树视图' }}
      </button>
    </div>
    <button
      type="button"
      class="primary"
      :disabled="!props.draft.text.trim()"
      @click="formatText(false)"
    >
      格式化
    </button>
    <button type="button" :disabled="!props.draft.text.trim()" @click="formatText(true)">
      压缩
    </button>
    <button :disabled="!content" @click="sortAndFormat">排序</button>
    <span style="flex: 1" />
    <ImportFiles
      ref="picker"
      label="打开"
      accept=".json,.jsonc,.yaml,.yml,.txt,application/json,text/yaml"
      :primary="false"
      @files="openFiles"
    />
    <ToolActionMenu label="复制" :items="copies()" />
    <button type="button" :disabled="!content" @click="exportJson">导出</button>
    <ToolActionMenu label="更多" compact :items="more()" />
  </div>

  <div v-if="finding && jsonDraft.view === 'edit'" class="bar">
    <input
      v-model="needle"
      type="search"
      aria-label="查找"
      placeholder="查找"
      @keydown.enter="find"
    /><input v-model="replacement" placeholder="替换为" aria-label="替换为" /><button
      :disabled="!needle"
      @click="find"
    >
      下一处</button
    ><button
      :disabled="!needle"
      @click="applyTransform((t) => t.replaceAll(needle, () => replacement), '全部替换')"
    >
      全部替换</button
    ><button @click="finding = false">关闭</button>
  </div>
  <ToolSplitView :single="!pathOpen">
    <div class="json-main">
      <div v-if="props.draft.view === 'edit'" class="editor-holder">
        <CodeArea
          ref="codeArea"
          :error-line="diagnostics.ok ? 0 : diagnostics.line"
          v-model="props.draft.text"
          placeholder="输入 JSON 或 JSONC（支持注释）；直接粘贴 YAML 或 XML 会自动转换为 JSON…"
          aria-label="JSON 编辑器"
          @cursor="cursor = $event"
          @paste.capture="onPaste"
        />
      </div>
      <template v-else>
        <div class="bar tree-bar" style="flex: none">
          <input
            v-model="treeFilter"
            placeholder="筛选键名或值…"
            aria-label="筛选树节点"
            style="flex: 1; max-width: 260px"
          />
          <button type="button" @click="expandTree(true)">全部展开</button>
          <button type="button" @click="expandTree(false)">全部折叠</button>
          <small class="hint">支持按键名或值筛选 · 悬停行可复制值与路径</small>
        </div>
        <div class="tree-holder">
          <JsonNode
            v-if="treeReady"
            :value="tree"
            label="$"
            :depth="0"
            path="$"
            :expand-token="expandToken"
            :expand-open="expandOpen"
            :filter="treeFilter"
            @notice="notice = $event"
          />
          <small v-else class="hint">正在生成树视图…</small>
        </div>
      </template>
    </div>
    <template #right
      ><section class="tool-card path-card">
        <div class="bar">
          <label class="path-label">路径过滤</label>
          <input
            v-model="props.draft.path"
            class="mono path-input"
            placeholder='this.items[0].name 或 $.data["a.b"]'
            aria-label="JSON 路径过滤"
          />
          <button
            type="button"
            :disabled="!pathResult.text || !!pathResult.error"
            @click="copy(pathResult.text)"
          >
            复制结果
          </button>
          <button type="button" @click="props.draft.path = ''">清空路径</button
          ><button aria-label="关闭路径筛选" @click="pathOpen = false">×</button>
        </div>
        <small v-if="pathResult.error" role="alert">{{ pathResult.error }}</small>
        <pre v-else-if="jsonDraft.path" class="path-preview mono">{{ pathResult.text }}</pre>
      </section>
    </template></ToolSplitView
  >
  <input
    v-if="fallback"
    ref="manual"
    readonly
    :value="fallback"
    aria-label="手动复制"
    @focus="($event.target as HTMLInputElement).select()"
  />

  <footer class="tool-statusbar">
    <span :class="{ error: !diagnostics.ok }" role="status">
      <template v-if="diagnostics.ok"
        >{{ diagnostics.message === 'JSON 有效' ? '✓ ' : '' }}{{ diagnostics.message }}</template
      >
      <template v-else>
        {{ diagnostics.message }}
        <button
          type="button"
          class="jump-btn"
          @click="codeArea?.focusLine(diagnostics.line, diagnostics.column)"
        >
          跳转定位
        </button>
      </template>
    </span>
    <span v-if="status || notice || copyStatus" class="hint" role="status">{{
      notice || status || copyStatus
    }}</span>
    <span class="hint mono"
      >行 {{ cursor.line }}，列 {{ cursor.column }} · {{ props.draft.text.length }} 字符 ·
      {{ bytesText }}</span
    >
  </footer>
</template>

<style scoped>
.json-main {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  gap: 8px;
}
.editor-holder {
  display: flex;
  flex: 1;
  min-height: 150px;
  overflow: hidden;
}
.tree-bar {
  flex: none;
}
.tree-holder {
  flex: 1;
  min-height: 150px;
  overflow: auto;
  padding: 8px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  background: var(--field);
}
.path-card {
  min-height: 0;
  overflow: auto;
  flex: none;
}
.path-label {
  font-size: var(--text-caption-size);
  font-weight: 600;
  white-space: nowrap;
}
.path-input {
  flex: 1;
}
.path-preview {
  margin: 0;
  flex: 1;
  min-height: 40px;
  padding: 8px;
  border-radius: var(--radius-control);
  background: var(--field);
  font-size: var(--text-caption-size);
  overflow: auto;
  white-space: pre;
}
.path-quick {
  padding: 6px 10px;
  border: 1px dashed var(--meowv-os-divider);
  border-radius: var(--radius-control);
}
.quick-input {
  flex: 1;
  min-width: 160px;
}
.hint-btn {
  font-size: var(--text-caption-size);
  color: var(--text-secondary);
}
.jump-btn {
  padding: 1px 6px !important;
  margin-left: 6px;
  font-size: var(--text-micro-size);
}
.error {
  color: #d65945;
}
</style>
