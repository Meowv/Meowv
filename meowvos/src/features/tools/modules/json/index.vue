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
import { useFileCommands } from '../../session/commands';
import { useCopy } from '../../shared/useCopy';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string>; incoming?: File; shown?: boolean }>();
const emit = defineEmits<{ dirty: [boolean]; received: [boolean] }>();
const jsonDraft = props.draft;
jsonDraft.text ??= '';
jsonDraft.path ??= '';
jsonDraft.view ??= 'edit';

const status = ref(''),
  notice = ref(''),
  busy = ref(false),
  sortKeys = ref(false),
  tree = shallowRef<unknown>(),
  treeReady = ref(false),
  expandToken = ref(0),
  expandOpen = ref(true),
  treeFilter = ref(''),
  cursor = ref({ line: 1, column: 1 });
const past = shallowRef<string[]>([]),
  future = shallowRef<string[]>([]);
const codeArea = ref<InstanceType<typeof CodeArea>>();
const { copy, status: copyStatus, fallback } = useCopy();

watch(
  () => [jsonDraft.text, jsonDraft.view],
  () => emit('dirty', !!jsonDraft.text),
);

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
    status.value = `已${label}`;
  } catch (error) {
    status.value = describeJsonError(jsonDraft.text, error);
  }
}
function formatText(compact = false) {
  applyTransform((text) => format(text, compact, '', sortKeys.value), compact ? '压缩' : '格式化');
}
function stripOnlyComments() {
  applyTransform((text) => uncomment(text, false).trim(), '去除注释');
}
function sortAndFormat() {
  sortKeys.value = !sortKeys.value;
  formatText(false);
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
    notice.value = '已复制压缩转义字符串';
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
  () => (treeReady.value = false),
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

async function openFiles(files: File[]) {
  const file = files[0];
  if (!file) return;
  if (file.size > 4 * 1024 ** 2) {
    status.value = '文件超过 4 MiB 上限';
    return;
  }
  const raw = await file.text();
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
}
watch(
  () => props.incoming,
  async (file) => {
    if (!file) return;
    await openFiles([file]);
    emit('received', true);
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
    diagTimer = setTimeout(() => {
      if (!text.trim()) {
        diagnostics.value = { ok: true, message: '等待输入', line: 1, column: 1 };
        return;
      }
      try {
        parse(uncomment(text));
        diagnostics.value = { ok: true, message: '语法有效', line: 1, column: 1 };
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
    <button
      type="button"
      :disabled="!props.draft.text.trim()"
      title="仅移除注释，不改缩进或尾逗号"
      @click="stripOnlyComments"
    >
      去注释
    </button>
    <button
      type="button"
      :disabled="!props.draft.text.trim()"
      :aria-pressed="sortKeys"
      title="格式化时按键名排序"
      @click="sortAndFormat"
    >
      键排序
    </button>
    <button type="button" :disabled="!props.draft.text.trim()" @click="copyCompact">
      {{ copyStatus === '已复制' ? '✓ 已复制' : '压缩复制' }}
    </button>
    <button
      type="button"
      :disabled="!props.draft.text.trim()"
      title="复制可直接嵌入字符串的转义文本"
      @click="copyEscaped"
    >
      转义复制
    </button>
    <button
      type="button"
      :disabled="!props.draft.text.trim()"
      title="将 YAML 内容转换为 JSON"
      @click="convertYamlNow()"
    >
      YAML 转 JSON
    </button>
    <button
      type="button"
      :disabled="!props.draft.text.trim()"
      title="将 XML 内容转换为 JSON"
      @click="convertXmlNow()"
    >
      XML 转 JSON
    </button>
    <span style="flex: 1" />
    <ImportFiles
      label="打开文件"
      accept=".json,.jsonc,.yaml,.yml,.txt,application/json,text/yaml"
      :primary="false"
      @files="openFiles"
    />
    <button type="button" :disabled="!props.draft.text.trim()" @click="exportJson">导出</button>
  </div>

  <div v-if="props.draft.view === 'edit'" class="editor-holder">
    <CodeArea
      ref="codeArea"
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

  <section
    v-if="props.draft.path || pathResult.text || pathResult.error"
    class="tool-card path-card"
  >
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
      <button type="button" @click="props.draft.path = ''">清空路径</button>
    </div>
    <small v-if="pathResult.error" role="alert">{{ pathResult.error }}</small>
    <pre v-else class="path-preview mono">{{ pathResult.text }}</pre>
  </section>
  <div v-else class="bar path-quick" style="flex: none">
    <span class="hint">路径筛选（右侧独立预览，不覆盖原文）：</span>
    <input
      v-model="props.draft.path"
      class="mono quick-input"
      placeholder="如 $.items[0].name 或 $['a.b']"
      aria-label="快速路径筛选"
    />
    <small class="hint">支持中括号、含点键名</small>
  </div>

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    aria-label="手动复制"
    @focus="($event.target as HTMLInputElement).select()"
  />

  <footer class="tool-statusbar">
    <span :class="{ error: !diagnostics.ok }" role="status">
      <template v-if="diagnostics.ok">✓ {{ diagnostics.message }}</template>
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
  flex: none;
}
.path-label {
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.path-input {
  flex: 1;
}
.path-preview {
  margin: 0;
  max-height: 140px;
  min-height: 40px;
  padding: 8px;
  border-radius: var(--radius-control);
  background: var(--field);
  font-size: 12px;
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
  font-size: 12px;
  color: var(--text-secondary);
}
.jump-btn {
  padding: 1px 6px !important;
  margin-left: 6px;
  font-size: 11px;
}
.error {
  color: #d65945;
}
</style>
