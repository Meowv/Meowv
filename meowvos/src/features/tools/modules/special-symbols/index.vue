<script setup lang="ts">
import { defaultT } from '@/i18n';
import { useToolCommands } from '../../session/commands';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  categoryLabels,
  displayGlyphOf,
  formatCodePoint,
  htmlEntityOf,
  isCombiningGlyph,
  loadSymbolCategory,
  specialSymbolCategoryIds,
  type CharacterItem,
  type SpecialSymbolCategoryId,
} from './categories';
import { buildIndex, filterSymbols, type IndexedSymbol } from './search';
import { useCopy } from '../../shared/useCopy';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';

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

async function ensureCategory(id: SpecialSymbolCategoryId) {
  if (loaded.value[id]) return;
  const items = await loadSymbolCategory(id);
  loaded.value = { ...loaded.value, [id]: buildIndex(id, items) };
}
function reportLoadError(run: () => void) {
  showToast(defaultT('tools.special-symbols.couldntLoadSymbolsClickTo'), {
    kind: 'error',
    key: 'tools-symbols-load-error',
    action: { label: defaultT('common.retry'), run },
  });
}
async function loadCurrent() {
  const id = ++loadSeq;
  loading.value = true;
  try {
    await ensureCategory(d.group as SpecialSymbolCategoryId);
    if (id === loadSeq) dismissToastKey('tools-symbols-load-error');
  } catch {
    if (id === loadSeq) reportLoadError(() => void loadCurrent());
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
    reportLoadError(() => void loadAllForSearch());
  }
}
function resetCopied() {
  clearTimeout(copyTimer);
  copiedValue.value = '';
}
watch(
  () => d.group,
  () => {
    resetCopied();
    void loadCurrent();
  },
);
let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => d.text,
  (value) => {
    resetCopied();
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
  const payload = payloadOf(entry.item, d.copyMode);
  resetCopied();
  if (!(await copy(payload))) return;
  track();
  history.value = [entry, ...history.value.filter((r) => r.value !== entry.value)].slice(0, 24);
  d.recent = JSON.stringify(history.value);
  copiedValue.value = entry.value;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedValue.value = ''), 2000);
}
const track = useToolCommands(props, () => [
  ['copy-character', defaultT('tools.special-symbols.copyCharacter'), () => (d.copyMode = 'char')],
  ['copy-html', defaultT('tools.special-symbols.copyHtmlEntity'), () => (d.copyMode = 'html')],
  ['copy-code', defaultT('tools.special-symbols.copyCodePoint'), () => (d.copyMode = 'code')],
  [
    'show-code',
    defaultT('tools.special-symbols.showCodePoints'),
    () => (details.value = !details.value),
  ],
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
  dismissToastKey('tools-symbols-load-error');
  loadSeq++;
});
</script>

<template>
  <div class="bar search-bar" style="flex: none">
    <input
      v-model="d.text"
      class="search-input"
      type="search"
      :placeholder="defaultT('tools.special-symbols.searchSymbolsChinesePinyinEnglishU')"
      :aria-label="defaultT('tools.special-symbols.searchSpecialSymbols')"
    />
    <div class="seg" role="group" :aria-label="defaultT('tools.special-symbols.copyFormat')">
      <button type="button" :aria-pressed="d.copyMode === 'char'" @click="d.copyMode = 'char'">
        {{ defaultT('tools.special-symbols.character') }}
      </button>
      <button type="button" :aria-pressed="d.copyMode === 'html'" @click="d.copyMode = 'html'">
        {{ defaultT('tools.special-symbols.htmlEntities') }}
      </button>
      <button type="button" :aria-pressed="d.copyMode === 'code'" @click="d.copyMode = 'code'">
        {{ defaultT('tools.special-symbols.uCodePoint') }}
      </button>
    </div>
    <label
      ><input v-model="details" type="checkbox" />{{
        defaultT('tools.special-symbols.showCodePoints')
      }}</label
    >
  </div>

  <div
    class="cat-strip desktop-app-scroll"
    role="group"
    :aria-label="defaultT('tools.special-symbols.symbolCategories')"
  >
    <button
      class="cat-pill"
      :aria-pressed="recent"
      @click="
        recent = true;
        d.text = '';
        resetCopied();
      "
    >
      {{ defaultT('tools.special-symbols.recentlyCopied') }}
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
        resetCopied();
      "
    >
      {{ categoryLabels[id] }}
    </button>
  </div>

  <div class="symbol-scroll desktop-app-scroll">
    <div v-if="!visible.length && loading" class="empty-state hint">
      {{ defaultT('tools.special-symbols.loadingCategories') }}
    </div>
    <div v-else-if="!visible.length" class="empty-state hint">
      <span v-if="searching">{{
        defaultT('tools.special-symbols.noResults', { query: d.text })
      }}</span>
      <span v-else>{{ defaultT('tools.special-symbols.noSymbolsInThisCategory') }}</span>
      <button v-if="d.text" type="button" @click="d.text = ''">
        {{ defaultT('common.resetSearch') }}
      </button>
    </div>
    <div v-else class="symbol-grid">
      <button
        v-for="(entry, i) in visible"
        :key="entry.category + ':' + entry.value + ':' + i"
        type="button"
        class="symbol-cell"
        :class="{ 'is-copied': copiedValue === entry.value }"
        @keydown="navigate($event, i)"
        :title="`${entry.item.name} · ${formatCodePoint(entry.item.value)}${entry.item.html ? ' · ' + entry.item.html : ''}`"
        :aria-label="`${entry.item.name} ${formatCodePoint(entry.item.value)}`"
        @click="selectItem(entry)"
      >
        <span
          class="symbol-glyph"
          :class="{ 'is-combining': isCombiningGlyph(entry.item.value) }"
          >{{ displayGlyphOf(entry.item.value) }}</span
        >
        <span v-if="copiedValue === entry.value" class="symbol-copied-badge" aria-hidden="true"
          >✓</span
        >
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
  position: relative;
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
  background: var(--meowv-os-selected) !important;
}
.symbol-cell.is-copied {
  background: var(--meowv-os-selected) !important;
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}
.symbol-copied-badge {
  position: absolute;
  top: 3px;
  right: 4px;
  font-size: 10px;
  line-height: 1;
  color: var(--accent);
}
.symbol-glyph {
  font-size: 21px;
  line-height: 1.2;
  max-width: 100%;
  overflow: hidden;
}
/* 系统字体栈缺少 U+25CC 与部分组合符号字形，组合符号需改用覆盖完整的字体。 */
.symbol-glyph.is-combining {
  font-family: Arial, 'Segoe UI Symbol', 'Arial Unicode MS', 'Noto Sans Symbols 2', sans-serif;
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
</style>
