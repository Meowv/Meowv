<script setup lang="ts">
import { useToolCommands } from '../../session/commands';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  categoryLabels,
  formatCodePoint,
  htmlEntityOf,
  loadSymbolCategory,
  specialSymbolCategoryIds,
  type CharacterItem,
  type SpecialSymbolCategoryId,
} from './categories';
import { buildIndex, filterSymbols, type IndexedSymbol } from './search';
import { useCopy } from '../../shared/useCopy';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ id?: string; shown?: boolean; draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;

const legacyGroups: Record<string, SpecialSymbolCategoryId> = {
  全部: 'Popular',
  数学: 'Math',
  箭头: 'Arrows',
  标点: 'Punctuation',
  图形: 'Symbols',
  组合: 'Emoji',
};
if (!specialSymbolCategoryIds.includes(d.group as SpecialSymbolCategoryId)) {
  d.group = legacyGroups[d.group ?? ''] ?? 'Popular';
}
d.text ??= '';
d.copyMode ??= 'char';

const loaded = ref<Partial<Record<SpecialSymbolCategoryId, IndexedSymbol[]>>>({}),
  loading = ref(false),
  loadError = ref(''),
  hovered = ref<IndexedSymbol>(),
  copiedLabel = ref(''),
  copiedValue = ref(''),
  allRequested = ref(false);

let loadSeq = 0,
  copyTimer: ReturnType<typeof setTimeout> | undefined;
const { copy, status, fallback, manual } = useCopy();

const searching = computed(() => d.text.trim().length > 0);
const details = ref(false),
  recent = ref(false);
const history = ref<IndexedSymbol[]>(JSON.parse(d.recent || '[]'));
const matches = computed(() => {
  if (recent.value && !searching.value) return history.value;
  const index = specialSymbolCategoryIds.flatMap((id) => loaded.value[id] ?? []);
  return filterSymbols(index, d.text, {
    category: searching.value ? 'all' : (d.group as SpecialSymbolCategoryId),
    limit: 801,
  });
});
const visible = computed(() => matches.value.slice(0, 800));
const totalInView = computed(() =>
  specialSymbolCategoryIds
    .filter((id) => searching.value || id === d.group)
    .reduce((sum, id) => sum + (loaded.value[id]?.length ?? 0), 0),
);
const truncated = computed(() => matches.value.length > 800);

async function ensureCategory(id: SpecialSymbolCategoryId) {
  if (loaded.value[id]) return;
  const items = await loadSymbolCategory(id);
  loaded.value = { ...loaded.value, [id]: buildIndex(id, items) };
}
async function loadCurrent() {
  const id = ++loadSeq;
  loading.value = true;
  loadError.value = '';
  try {
    await ensureCategory(d.group as SpecialSymbolCategoryId);
  } catch {
    if (id === loadSeq) loadError.value = '符号数据加载失败，请点击重试';
  } finally {
    if (id === loadSeq) loading.value = false;
  }
}
async function loadAllForSearch() {
  if (allRequested.value) return;
  allRequested.value = true;
  try {
    await Promise.all(specialSymbolCategoryIds.map(ensureCategory));
  } catch {
    allRequested.value = false;
  }
}
watch(
  () => d.group,
  () => {
    void loadCurrent();
  },
);
let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => d.text,
  (value) => {
    emit('dirty', false);
    clearTimeout(searchTimer);
    if (value.trim()) searchTimer = setTimeout(() => void loadAllForSearch(), 80);
  },
);
onMounted(() => {
  void loadCurrent();
  if (searching.value) void loadAllForSearch();
});

function payloadOf(item: CharacterItem, mode: string) {
  if (mode === 'html') return htmlEntityOf(item) || formatCodePoint(item.value);
  if (mode === 'code') return formatCodePoint(item.value);
  return item.value;
}
async function selectItem(entry: IndexedSymbol) {
  hovered.value = entry;
  const payload = payloadOf(entry.item, d.copyMode);
  copiedLabel.value = '';
  if (!(await copy(payload))) return;
  track();
  history.value = [entry, ...history.value.filter((r) => r.value !== entry.value)].slice(0, 24);
  d.recent = JSON.stringify(history.value);
  copiedLabel.value = payload;
  copiedValue.value = entry.value;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedLabel.value = ''), 2000);
}
const detailText = computed(() => {
  const entry = hovered.value;
  if (!entry) return '点击符号复制 · 悬停查看名称、Unicode 码点与 HTML 实体';
  const entity = htmlEntityOf(entry.item) || '—';
  const zh = entry.extra.match(/[一-鿿]+/)?.[0] || categoryLabels[entry.category];
  return `点击复制 · ${zh} · ${entry.item.name} · ${formatCodePoint(entry.item.value)} · ${entity}`;
});
const track = useToolCommands(props, () => [
  ['copy-character', '复制字符', () => (d.copyMode = 'char')],
  ['copy-html', '复制 HTML 实体', () => (d.copyMode = 'html')],
  ['copy-code', '复制码点', () => (d.copyMode = 'code')],
  ['show-code', '显示码点', () => (details.value = !details.value)],
]);
function navigate(e: KeyboardEvent, i: number) {
  const el = e.currentTarget as HTMLElement,
    grid = el.parentElement!;
  const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const offset: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowDown: cols,
    ArrowUp: -cols,
  };
  if (!offset[e.key]) return;
  e.preventDefault();
  (grid.children[i + offset[e.key]] as HTMLElement | undefined)?.focus();
}
onBeforeUnmount(() => {
  clearTimeout(copyTimer);
  clearTimeout(searchTimer);
  loadSeq++;
});
</script>

<template>
  <div class="bar search-bar" style="flex: none">
    <input
      v-model="d.text"
      class="search-input"
      type="search"
      placeholder="搜索符号、中文/拼音/英文名称、U+ 码点或 HTML 实体…"
      aria-label="搜索特殊符号"
    />
    <div class="seg" role="group" aria-label="复制格式">
      <button type="button" :aria-pressed="d.copyMode === 'char'" @click="d.copyMode = 'char'">
        字符
      </button>
      <button type="button" :aria-pressed="d.copyMode === 'html'" @click="d.copyMode = 'html'">
        HTML 实体
      </button>
      <button type="button" :aria-pressed="d.copyMode === 'code'" @click="d.copyMode = 'code'">
        U+ 码点
      </button>
    </div>
    <label><input v-model="details" type="checkbox" />显示码点</label>
  </div>

  <div class="cat-strip" role="group" aria-label="符号分类">
    <button
      class="cat-pill"
      :aria-pressed="recent"
      @click="
        recent = true;
        d.text = '';
      "
    >
      最近复制
    </button>
    <button
      v-for="id in specialSymbolCategoryIds"
      :key="id"
      type="button"
      class="cat-pill"
      :aria-pressed="!recent && d.group === id"
      @click="
        recent = false;
        d.group = id;
        d.text = '';
      "
    >
      {{ categoryLabels[id] }}
    </button>
  </div>

  <div class="symbol-scroll">
    <div v-if="loadError" class="empty-state">
      <p role="alert">{{ loadError }}</p>
      <button type="button" @click="loadCurrent">重试</button>
    </div>
    <div v-else-if="!visible.length && loading" class="empty-state hint">正在加载分类数据…</div>
    <div v-else-if="!visible.length" class="empty-state hint">
      <span v-if="searching">跨 10 个分类未找到匹配 “{{ d.text }}” 的符号</span>
      <span v-else>该分类暂无符号</span>
      <button v-if="d.text" type="button" @click="d.text = ''">清空搜索</button>
    </div>
    <div v-else class="symbol-grid">
      <button
        v-for="(entry, i) in visible"
        :key="entry.category + ':' + entry.value + ':' + i"
        type="button"
        class="symbol-cell"
        @keydown="navigate($event, i)"
        :title="`${entry.item.name} · ${formatCodePoint(entry.item.value)}${entry.item.html ? ' · ' + entry.item.html : ''}`"
        :aria-label="`${entry.item.name} ${formatCodePoint(entry.item.value)}`"
        @click="selectItem(entry)"
        @mouseenter="hovered = entry"
        @focus="hovered = entry"
      >
        <span v-if="copiedLabel && copiedValue === entry.value">✓</span
        ><span v-else class="symbol-glyph">{{ entry.item.value }}</span>
        <span v-if="details" class="symbol-code">{{
          formatCodePoint(entry.item.value).replace('U+', '')
        }}</span>
      </button>
    </div>
  </div>

  <input
    v-if="fallback"
    ref="manual"
    readonly
    :value="fallback"
    :aria-label="status"
    @focus="($event.target as HTMLInputElement).select()"
  />
  <footer class="tool-statusbar">
    <span class="detail-line" :class="{ copied: copiedLabel }" role="status">
      <template v-if="copiedLabel">✓ 已复制 {{ copiedLabel }}</template>
      <template v-else
        ><strong style="font-size: 22px">{{ hovered?.value }}</strong> {{ detailText }}</template
      >
    </span>
    <span class="hint">
      <template v-if="searching">{{
        truncated
          ? '匹配超过 800 项，仅显示前 800 项，请缩小范围'
          : '匹配 ' + visible.length + ' 项'
      }}</template>
      <template v-else-if="recent">最近复制 · {{ history.length }} 项</template
      ><template v-else
        >{{ categoryLabels[d.group as SpecialSymbolCategoryId] }} · 已载入 {{ totalInView }} 项{{
          truncated ? '（仅显示前 800 项，可搜索缩小范围）' : ''
        }}</template
      >
    </span>
  </footer>
</template>

<style scoped>
.cat-strip {
  display: flex;
  flex-wrap: nowrap;
  gap: 6px;
  flex: none;
  overflow-x: auto;
  padding-bottom: 2px;
}
.cat-pill {
  flex: none;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 999px !important;
  background: var(--meowv-os-tile) !important;
  font-size: var(--text-caption-size);
}
.cat-pill[aria-pressed='true'] {
  background: var(--meowv-os-selected) !important;
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  color: var(--accent) !important;
  font-weight: 600;
}
.search-input {
  flex: 1;
  min-width: 160px;
}
.symbol-scroll {
  flex: 1;
  min-height: 120px;
  overflow: auto;
  padding: 4px 2px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--field) 55%, transparent);
}
.symbol-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(52px, 1fr));
  gap: 5px;
  padding: 6px;
}
.symbol-cell {
  display: flex !important;
  flex-direction: column;
  justify-content: center;
  gap: 1px;
  height: 52px;
  min-width: 0 !important;
  padding: 2px !important;
  border: 1px solid transparent;
  border-radius: 8px !important;
  background: transparent !important;
}
.symbol-cell:hover,
.symbol-cell:focus-visible {
  border-color: color-mix(in srgb, var(--accent) 40%, transparent) !important;
  background: var(--meowv-os-selected) !important;
}
.symbol-glyph {
  font-size: 21px;
  line-height: 1.2;
  max-width: 100%;
  overflow: hidden;
}
.symbol-code {
  font-size: var(--text-micro-size);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--text-muted);
  line-height: 1;
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 120px;
}
.detail-line {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail-line.copied {
  color: var(--accent);
  font-weight: 600;
}
</style>
