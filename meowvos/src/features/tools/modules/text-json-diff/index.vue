<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import DiffInput from '../../components/DiffInput.vue';
import ToolSplitView from '../../components/ToolSplitView.vue';
import ToolActionMenu from '../../components/ToolActionMenu.vue';
import { useToolCommands, useSelectedAction, type Action } from '../../session/commands';
import { compareJson, compareText, type DiffRow, type StructuralDifference } from './diff';
import { useCopy } from '../../shared/useCopy';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  id?: string;
  shown?: boolean;
  action?: string;
  draft: Record<string, string>;
}>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
useSelectedAction(props, () => d.mode || 'text');

const PREFS_KEY = 'meowvos.tools.diff.prefs';
let savedPrefs: Record<string, string> = {};
try {
  savedPrefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
} catch {
  savedPrefs = {};
}

d.text ??= '';
d.right ??= '';
d.jsonLeft ??= '';
d.jsonRight ??= '';
d.mode ??= savedPrefs.mode || 'text';
d.view = 'split';
d.granularity ??= savedPrefs.granularity || 'line';
d.optCase ??= savedPrefs.optCase || '0';
d.optWs ??= savedPrefs.optWs || '0';
d.optBlank ??= savedPrefs.optBlank || '0';
d.sort ??= savedPrefs.sort || '1';

const leftModel = computed({
  get: () => (d.mode === 'json' ? d.jsonLeft : d.text),
  set: (value: string) => {
    if (d.mode === 'json') d.jsonLeft = value;
    else d.text = value;
  },
});
const rightModel = computed({
  get: () => (d.mode === 'json' ? d.jsonRight : d.right),
  set: (value: string) => {
    if (d.mode === 'json') d.jsonRight = value;
    else d.right = value;
  },
});

watch(
  () => [d.mode, d.view, d.granularity, d.optCase, d.optWs, d.optBlank, d.sort],
  () => {
    try {
      const { text: _t, right: _r, jsonLeft: _jl, jsonRight: _jr, ...prefs } = d;
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // 本地存储不可用时只保留会话内偏好
    }
  },
);

const rows = shallowRef<DiffRow[]>([]),
  changeIndexes = shallowRef<number[]>([]),
  structural = shallowRef<{
    differences: StructuralDifference[];
    summary: { added: number; removed: number; modified: number; typeChanged: number };
  }>(),
  status = ref(''),
  statusKind = ref<'info' | 'error'>('info'),
  cursor = ref(0),
  showRules = ref(false),
  showJsonPanel = ref(false),
  activePointer = ref('');
const leftInput = ref<InstanceType<typeof DiffInput>>(),
  rightInput = ref<InstanceType<typeof DiffInput>>();
const direct = computed(() => d.view === 'split' || !rows.value.length);
const resultBox = ref<HTMLElement>();
const expandedFolds = ref(new Set<string>());
const { copy, status: copyStatus, fallback } = useCopy();

type DisplayItem =
  | { kind: 'row'; row: DiffRow; rowIndex: number }
  | { kind: 'fold'; key: string; count: number; hiddenStart: number };

const displayItems = computed<DisplayItem[]>(() => {
  const list: DisplayItem[] = [];
  const source = rows.value;
  let i = 0;
  while (i < source.length) {
    if (source[i]!.type !== 'equal') {
      list.push({ kind: 'row', row: source[i]!, rowIndex: i });
      i++;
      continue;
    }
    const start = i;
    while (i < source.length && source[i]!.type === 'equal') i++;
    const len = i - start;
    const key = `${start}:${len}`;
    if (len <= 7 || expandedFolds.value.has(key)) {
      for (let k = start; k < i; k++) list.push({ kind: 'row', row: source[k]!, rowIndex: k });
    } else {
      list.push({ kind: 'row', row: source[start]!, rowIndex: start });
      list.push({ kind: 'row', row: source[start + 1]!, rowIndex: start + 1 });
      list.push({ kind: 'fold', key, count: len - 4, hiddenStart: start + 2 });
      list.push({ kind: 'row', row: source[i - 2]!, rowIndex: i - 2 });
      list.push({ kind: 'row', row: source[i - 1]!, rowIndex: i - 1 });
    }
  }
  return list;
});

let timer: ReturnType<typeof setTimeout> | undefined;

function runCompare() {
  const ignore = {
    case: d.optCase === '1',
    whitespace: d.optWs === '1',
    blankLines: d.optBlank === '1',
  };
  const granularity = (
    ['line', 'word', 'character'].includes(d.granularity) ? d.granularity : 'line'
  ) as 'line' | 'word' | 'character';
  status.value = '';
  statusKind.value = 'info';
  structural.value = undefined;
  if (!leftModel.value && !rightModel.value) {
    rows.value = [];
    changeIndexes.value = [];
    return;
  }
  if (d.mode === 'json') {
    if (!leftModel.value.trim() || !rightModel.value.trim()) {
      rows.value = [];
      changeIndexes.value = [];
      status.value = '请填写左右两侧的 JSON 后再对比';
      return;
    }
    try {
      const json = compareJson(leftModel.value, rightModel.value, d.sort === '1');
      structural.value = { differences: json.differences, summary: json.summary };
      const textResult =
        d.view === 'split'
          ? compareText(leftModel.value, rightModel.value, { granularity, ignore })
          : compareText(json.leftText, json.rightText, { granularity, ignore });
      rows.value = json.differences.length
        ? textResult.rows
        : textResult.rows.map((row) => ({ ...row, type: 'equal' }));
      changeIndexes.value = json.differences.length ? textResult.changeIndexes : [];
      cursor.value = 0;
      status.value = json.differences.length ? '' : 'JSON 结构一致';
      if (!json.differences.length) statusKind.value = 'info';
    } catch (error) {
      let message = error instanceof Error ? error.message : String(error);
      try {
        compareJson(leftModel.value, '{}', true);
      } catch (leftError) {
        message =
          '左侧 JSON 无效：' + (leftError instanceof Error ? leftError.message : String(leftError));
      }
      try {
        compareJson('{}', rightModel.value, true);
      } catch (rightError) {
        if (!message.startsWith('左侧')) {
          message =
            '右侧 JSON 无效：' +
            (rightError instanceof Error ? rightError.message : String(rightError));
        }
      }
      status.value = message;
      statusKind.value = 'error';
      rows.value = [];
      changeIndexes.value = [];
    }
    return;
  }
  try {
    const result = compareText(leftModel.value, rightModel.value, { granularity, ignore });
    rows.value = result.rows;
    changeIndexes.value = result.changeIndexes;
    cursor.value = 0;
    status.value = result.changeIndexes.length ? '' : '两侧内容一致';
  } catch (error) {
    status.value = error instanceof Error ? error.message : String(error);
    statusKind.value = 'error';
  }
}

function cellClass(row: DiffRow, side: 'left' | 'right'): string {
  if (row.type === 'change') return side === 'left' ? 'removed' : 'added';
  if (row.type === 'remove') return side === 'left' ? 'removed' : 'placeholder';
  if (row.type === 'add') return side === 'right' ? 'added' : 'placeholder';
  return 'equal';
}

watch(
  () => [
    leftModel.value,
    rightModel.value,
    d.mode,
    d.view,
    d.granularity,
    d.optCase,
    d.optWs,
    d.optBlank,
    d.sort,
  ],
  () => {
    emit('dirty', !!(d.text || d.right || d.jsonLeft || d.jsonRight));
    clearTimeout(timer);
    rows.value = [];
    changeIndexes.value = [];
    structural.value = undefined;
    timer = setTimeout(runCompare, 250);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(timer));

const currentChangeRow = computed(() =>
  changeIndexes.value.length ? changeIndexes.value[cursor.value % changeIndexes.value.length] : -1,
);

function jump(step: number) {
  const total = changeIndexes.value.length;
  if (!total) return;
  cursor.value = (((cursor.value + step) % total) + total) % total;
  void scrollToRow(currentChangeRow.value);
}
async function scrollToRow(rowIndex: number) {
  if (rowIndex < 0) return;
  await nextTick();
  if (direct.value) {
    const row = rows.value[rowIndex];
    if (row?.leftLine) leftInput.value?.reveal(row.leftLine);
    if (row?.rightLine) rightInput.value?.reveal(row.rightLine);
    return;
  }
  resultBox.value?.querySelector(`[data-row="${rowIndex}"]`)?.scrollIntoView({
    block: 'center',
    behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'instant'
      : 'smooth',
  });
}
async function locatePointer(diff: StructuralDifference) {
  if (direct.value) {
    d.view = 'inline';
    await nextTick();
    clearTimeout(timer);
    runCompare();
    await nextTick();
  }
  activePointer.value = diff.pointer;
  const line = diff.originalLine ?? diff.modifiedLine ?? 1;
  const idx =
    rows.value.findIndex((r) => (r.leftLine ?? r.rightLine) === line && r.type !== 'equal') !== -1
      ? rows.value.findIndex((r) => (r.leftLine ?? r.rightLine) === line && r.type !== 'equal')
      : rows.value.findIndex((r) => (r.leftLine ?? r.rightLine) === line);
  if (idx >= 0) {
    const changePos = changeIndexes.value.findIndex((c) => c >= idx);
    if (changePos >= 0) cursor.value = changePos;
    void scrollToRow(idx);
  }
}

function swapSides() {
  const l = leftModel.value;
  leftModel.value = rightModel.value;
  rightModel.value = l;
}
function loadSample() {
  if (d.mode === 'json') {
    leftModel.value = '{\n  "name": "meowv",\n  "version": 1,\n  "tags": ["os"]\n}';
    rightModel.value =
      '{\n  "name": "meowv",\n  "version": 2,\n  "tags": ["os", "tools"],\n  "beta": true\n}';
  } else {
    leftModel.value = '第一行保持不变\n旧版文字\n共同结尾';
    rightModel.value = '第一行保持不变\n新版文字已修改\n新增的一行\n共同结尾';
  }
}

const kindLabels: Record<StructuralDifference['kind'], string> = {
  added: '新增',
  removed: '删除',
  modified: '修改',
  'type-changed': '类型变化',
};
function toggleFold(key: string) {
  const next = new Set(expandedFolds.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedFolds.value = next;
}
const extras = (): Action[] => [
  ['sample', '示例', loadSample],
  ['copy-left', '复制左侧', () => copy(leftModel.value), !!leftModel.value],
  ['copy-right', '复制右侧', () => copy(rightModel.value), !!rightModel.value],
  [
    'clear',
    '清空内容',
    () => {
      leftModel.value = '';
      rightModel.value = '';
    },
    !!(leftModel.value || rightModel.value),
    'edit',
  ],
];
const track = useToolCommands(props, () => [
  ['swap', '交换内容', swapSides],
  ['previous', '上一个差异', () => jump(-1), !!changeIndexes.value.length],
  ['next', '下一个差异', () => jump(1), !!changeIndexes.value.length],
  ...extras(),
]);
watch(
  () => props.action,
  (a) => {
    if (a) d.mode = a === 'json' ? 'json' : 'text';
  },
  { immediate: true },
);
watch([leftModel, rightModel], () => {
  if (leftModel.value || rightModel.value) track(d.mode);
});
</script>

<template>
  <div class="bar" style="flex: none; justify-content: space-between">
    <div class="bar">
      <div class="seg" role="group" aria-label="对比模式">
        <button type="button" :aria-pressed="d.mode === 'text'" @click="d.mode = 'text'">
          文本
        </button>
        <button type="button" :aria-pressed="d.mode === 'json'" @click="d.mode = 'json'">
          JSON
        </button>
      </div>
      <div class="seg" role="group" aria-label="对比粒度">
        <button
          type="button"
          :aria-pressed="d.granularity === 'line'"
          @click="d.granularity = 'line'"
        >
          按行
        </button>
        <button
          type="button"
          :aria-pressed="d.granularity === 'word'"
          @click="d.granularity = 'word'"
        >
          按词
        </button>
        <button
          type="button"
          :aria-pressed="d.granularity === 'character'"
          @click="d.granularity = 'character'"
        >
          按字符
        </button>
      </div>
      <div class="seg" role="group" aria-label="结果布局">
        <button type="button" :aria-pressed="d.view === 'split'" @click="d.view = 'split'">
          双栏编辑
        </button>
        <button type="button" :aria-pressed="d.view === 'inline'" @click="d.view = 'inline'">
          行内预览
        </button>
      </div>
      <button type="button" :aria-expanded="showRules" @click="showRules = !showRules">规则</button>
    </div>
    <div class="bar">
      <button type="button" title="交换左右两侧内容" @click="swapSides">交换</button>
      <ToolActionMenu label="更多" compact :items="extras()" />
    </div>
  </div>

  <div v-if="showRules" class="bar rules-card">
    <label
      ><input v-model="d.optCase" true-value="1" false-value="0" type="checkbox" />忽略大小写</label
    >
    <label
      ><input v-model="d.optWs" true-value="1" false-value="0" type="checkbox" />忽略空白差异</label
    >
    <label
      ><input v-model="d.optBlank" true-value="1" false-value="0" type="checkbox" />忽略空行</label
    >
    <label v-if="d.mode === 'json'"
      ><input
        v-model="d.sort"
        true-value="1"
        false-value="0"
        type="checkbox"
      />忽略键序（结构对齐）</label
    >
  </div>

  <div class="bar result-bar" style="flex: none">
    <div class="bar">
      <button type="button" :disabled="!changeIndexes.length" @click="jump(-1)">上一个</button>
      <span class="mono nav-count"
        >{{ changeIndexes.length ? cursor + 1 : 0 }} / {{ changeIndexes.length }}</span
      >
      <button type="button" :disabled="!changeIndexes.length" @click="jump(1)">下一个</button>
      <span v-if="currentChangeRow >= 0" class="hint mono">
        左行 {{ rows[currentChangeRow]?.leftLine ?? '—' }} · 右行
        {{ rows[currentChangeRow]?.rightLine ?? '—' }}
      </span>
    </div>
    <div class="bar">
      <button v-if="structural" type="button" @click="showJsonPanel = !showJsonPanel">
        {{ showJsonPanel ? '收起结构差异' : '展开结构差异' }}
      </button>
    </div>
  </div>

  <div class="diff-body" :class="{ withPanel: structural && showJsonPanel }">
    <ToolSplitView v-if="direct" sync
      ><DiffInput
        ref="leftInput"
        v-model="leftModel"
        :current="currentChangeRow"
        :rows="rows"
        side="left" /><template #right
        ><DiffInput
          ref="rightInput"
          v-model="rightModel"
          :current="currentChangeRow"
          :rows="rows"
          side="right" /></template
    ></ToolSplitView>
    <div
      v-else
      ref="resultBox"
      class="diff-scroll"
      :class="{ inline: d.view === 'inline' }"
      tabindex="0"
      aria-label="差异结果"
    >
      <div v-if="!rows.length" class="diff-empty hint">
        {{ status || '输入内容后将自动生成差异对比' }}
      </div>
      <template v-else>
        <template
          v-for="item in displayItems"
          :key="item.kind === 'row' ? 'r' + item.rowIndex : 'f' + item.key"
        >
          <button
            v-if="item.kind === 'fold'"
            type="button"
            class="fold-row"
            @click="toggleFold(item.key)"
          >
            展开 {{ item.count }} 行未改动的上下文
          </button>
          <div
            v-else
            :data-row="item.rowIndex"
            class="diff-row"
            :class="{ current: item.rowIndex === currentChangeRow }"
            @click="
              cursor = Math.max(
                0,
                changeIndexes.findIndex((c) => c >= item.rowIndex),
              )
            "
          >
            <div class="diff-cell" :class="cellClass(item.row, 'left')">
              <span class="ln">{{ item.row.leftLine ?? '' }}</span>
              <code v-if="item.row.leftSpans" class="mono"
                ><span
                  v-for="(s, si) in item.row.leftSpans"
                  :key="si"
                  :class="{ 'span-del': s.changed }"
                  >{{ s.text }}</span
                ></code
              >
              <code v-else class="mono">{{ item.row.left }}</code>
            </div>
            <div class="diff-cell" :class="cellClass(item.row, 'right')">
              <span class="ln">{{ item.row.rightLine ?? '' }}</span>
              <code v-if="item.row.rightSpans" class="mono"
                ><span
                  v-for="(s, si) in item.row.rightSpans"
                  :key="si"
                  :class="{ 'span-add': s.changed }"
                  >{{ s.text }}</span
                ></code
              >
              <code v-else class="mono">{{ item.row.right }}</code>
            </div>
          </div>
        </template>
      </template>
    </div>

    <aside v-if="structural && showJsonPanel" class="json-side tool-card">
      <div class="tool-card-head">
        <span>JSON 结构差异</span>
        <small class="hint">{{ structural.differences.length }} 处</small>
      </div>
      <div class="struct-summary mono">
        <span class="c-add">+{{ structural.summary.added }}</span>
        <span class="c-del">−{{ structural.summary.removed }}</span>
        <span>~{{ structural.summary.modified }}</span>
        <span>T{{ structural.summary.typeChanged }}</span>
      </div>
      <div class="struct-list">
        <button
          v-for="(diff, i) in structural.differences"
          :key="i"
          type="button"
          class="struct-item"
          :aria-pressed="activePointer === diff.pointer"
          @click="locatePointer(diff)"
        >
          <span class="struct-top">
            <strong :class="'kind-' + diff.kind">{{ kindLabels[diff.kind] }}</strong>
            <span class="mono pointer">{{ diff.pointer }}</span>
          </span>
          <small class="mono struct-vals">
            <span v-if="diff.kind !== 'added'">{{ diff.originalValue }}</span>
            <span v-if="diff.kind !== 'added' && diff.kind !== 'removed'"> → </span>
            <span v-if="diff.kind !== 'removed'">{{ diff.modifiedValue }}</span>
          </small>
        </button>
      </div>
    </aside>
  </div>

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    aria-label="手动复制"
    @focus="($event.target as HTMLInputElement).select()"
  />

  <footer class="tool-statusbar">
    <span
      :class="{ error: statusKind === 'error' }"
      :role="statusKind === 'error' ? 'alert' : 'status'"
    >
      {{ status || copyStatus }}
    </span>
    <span class="hint mono"
      >+{{
        structural ? structural.summary.added : rows.filter((r) => r.type === 'add').length
      }}
      −{{
        structural ? structural.summary.removed : rows.filter((r) => r.type === 'remove').length
      }}
      ~{{
        structural ? structural.summary.modified : rows.filter((r) => r.type === 'change').length
      }}</span
    >
  </footer>
</template>

<style scoped>
.rules-card {
  padding: 8px 12px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-control);
  background: var(--meowv-os-tile);
  gap: 14px;
}
.nav-count {
  min-width: 44px;
  text-align: center;
}
.diff-body {
  display: flex;
  flex: 1;
  min-height: 220px;
  gap: 10px;
  overflow: hidden;
}
.diff-body.withPanel {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
}
.diff-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  background: var(--field);
  font-size: var(--text-caption-size);
  line-height: 1.65;
}
.diff-empty {
  display: grid;
  place-items: center;
  height: 100%;
  min-height: 100px;
}
.diff-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.diff-cell {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  padding: 2px 8px 2px 4px;
  border-bottom: 1px solid color-mix(in srgb, var(--meowv-os-divider) 50%, transparent);
}
.diff-cell code {
  flex: 1;
  white-space: pre;
  font: inherit;
  background: transparent;
  padding: 0;
}
.ln {
  flex: none;
  width: 34px;
  color: var(--text-muted);
  text-align: right;
  user-select: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--text-micro-size);
}
.removed {
  background: light-dark(#fbe9e7, #d6594530);
}
.added {
  background: light-dark(#e5f6ef, #199b7030);
}
.placeholder {
  background: color-mix(in srgb, var(--text-muted) 6%, transparent);
}
.span-del {
  background: light-dark(#f5b7b1, #ff6b5570);
  border-radius: 2px;
}
.span-add {
  background: light-dark(#a9e5cb, #2ecc7155);
  border-radius: 2px;
}
.diff-row.current {
  box-shadow: inset 3px 0 var(--accent);
}
.fold-row {
  width: 100%;
  padding: 4px !important;
  border-radius: 0 !important;
  background: var(--meowv-os-hover) !important;
  color: var(--text-secondary);
  font-size: var(--text-micro-size);
}
.inline .diff-row {
  display: flex;
  flex-direction: column;
}
.inline .diff-row .placeholder {
  display: none;
}
.json-side {
  min-height: 0;
  overflow: hidden;
  padding: 10px;
}
.struct-summary {
  display: flex;
  gap: 10px;
  font-size: var(--text-caption-size);
}
.struct-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.struct-item {
  flex-direction: column;
  align-items: stretch !important;
  gap: 2px;
  padding: 6px 8px !important;
  text-align: left;
  border: 1px solid var(--meowv-os-divider);
  background: var(--field) !important;
}
.struct-top {
  display: flex;
  gap: 6px;
  min-width: 0;
}
.pointer {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.struct-vals {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-secondary);
}
.kind-added,
.c-add {
  color: light-dark(#136d47, #6ee7b7);
}
.kind-removed,
.c-del {
  color: light-dark(#b91c1c, #fca5a5);
}
.kind-type-changed {
  color: light-dark(#8f3089, #e5a8fa);
}
.error {
  color: #d65945;
}
@container (max-width:600px) {
  .diff-body {
    min-height: 430px;
  }
  .diff-body.withPanel {
    min-height: 620px;
  }
}
@container (max-width: 760px) {
  .diff-body.withPanel {
    display: flex;
    flex-direction: column;
  }
  .json-side {
    max-height: 180px;
    flex: none;
  }
}
</style>
