<script setup lang="ts">
import { escapeSearch } from '../shared/keyboard';
import { computed, ref, watch, nextTick } from 'vue';
import { defaultT as t } from '@/i18n';
import PreviewToolbar from '../shared/PreviewToolbar.vue';
import { columnLabel, type OfficePart, type OfficeText, type Paragraph } from './office';

const emit = defineEmits<{ 'image-ready': [] }>();
const props = defineProps<{
  parts: OfficePart[];
  odf?: boolean;
  hint?: string;
  database?: boolean;
}>();
const current = ref(0);
const part = computed(() => props.parts[current.value]);
const pictures = ref<string[]>([]);
watch(
  part,
  (value, _, cleanup) => {
    const urls = value.images?.map((blob) => URL.createObjectURL(blob)) ?? [];
    pictures.value = urls;
    cleanup(() => urls.forEach((url) => URL.revokeObjectURL(url)));
  },
  { immediate: true },
);
const sheet = computed(() => part.value.kind === 'xlsx');
const book = computed(() => part.value.kind === 'epub');
const slide = computed(() => part.value.kind === 'pptx');
const zoom = ref(100);
const query = ref('');
const active = ref(0);
const area = ref<HTMLElement>();
const titles = computed(() =>
  props.parts.map(({ kind, name, blocks }, i) => {
    if (kind === 'epub') return name || t('preview.chapterNumber', { index: i + 1 });
    if (kind === 'xlsx') return name || t('preview.sheetNumber', { index: i + 1 });
    const title =
      blocks.find((block) => block.tag === 'h2') ?? blocks.find((block) => block.tag !== 'table');
    const label = t('preview.slideNumber', { index: i + 1 });
    return title && title.tag !== 'table' ? label + ' · ' + title.text.slice(0, 48) : label;
  }),
);
const headings = computed(() =>
  part.value.blocks.filter(
    (block): block is Paragraph => block.tag === 'h2' || block.tag === 'h3' || block.tag === 'h4',
  ),
);
function heading(event: Event) {
  const select = event.target as HTMLSelectElement;
  if (select.value)
    area.value
      ?.querySelectorAll('h2,h3,h4')
      [Number(select.value)]?.scrollIntoView({ block: 'start' });
  select.value = '';
}
const results = computed(() => {
  const needle = query.value.trim().toLowerCase();
  const items: { page: number; item: OfficeText }[] = [];
  if (!needle) return items;
  props.parts.forEach(({ blocks }, page) => {
    function add(item: OfficeText) {
      if (item.text.toLowerCase().includes(needle)) items.push({ page, item });
    }
    for (const block of blocks) {
      if (block.tag === 'table') for (const row of block.rows) row.cells.forEach(add);
      else add(block);
    }
  });
  return items;
});
const hits = computed(() => new Set(results.value.map((row) => row.item)));
function match(item?: OfficeText) {
  if (!item || !hits.value.has(item)) return;
  return results.value[active.value]?.item === item ? 'current' : 'match';
}
async function focusHit(index: number) {
  const items = results.value;
  if (!items.length) return;
  active.value = (index + items.length) % items.length;
  current.value = items[active.value].page;
  await nextTick();
  area.value
    ?.querySelector('[data-hit="current"]')
    ?.scrollIntoView?.({ block: 'center', inline: 'center' });
}
watch(query, () => focusHit(0));
watch(current, (page) => {
  if (area.value) {
    area.value.scrollTop = 0;
    area.value.scrollLeft = 0;
  }
  if (results.value[active.value]?.page !== page)
    active.value = results.value.findIndex((row) => row.page === page);
});
function step(delta: number) {
  void focusHit(active.value === -1 && delta < 0 ? -1 : active.value + delta);
}
</script>
<template>
  <section class="office">
    <PreviewToolbar>
      <template v-if="sheet || slide || book">
        <button :aria-label="t('preview.prevPage')" :disabled="current === 0" @click="current--">
          ‹
        </button>
        <select
          class="parts"
          v-model="current"
          :aria-label="
            t(
              database
                ? 'preview.tables'
                : book
                  ? 'preview.chapter'
                  : sheet
                    ? 'preview.sheets'
                    : 'preview.slides',
            )
          "
        >
          <option v-for="(title, i) in titles" :key="i" :value="i">{{ title }}</option>
        </select>
        <span>{{ current + 1 }} / {{ parts.length }}</span>
        <button
          :aria-label="t('preview.nextPage')"
          :disabled="current + 1 === parts.length"
          @click="current++"
        >
          ›
        </button>
      </template>
      <select v-else-if="headings.length" :aria-label="t('preview.outline')" @change="heading">
        <option value="">{{ t('preview.outline') }}</option>
        <option v-for="(item, i) in headings" :key="i" :value="i">
          {{ item.text.slice(0, 80) }}
        </option>
      </select>
      <select :aria-label="t('preview.zoom')" v-model="zoom">
        <option v-for="n in [75, 90, 100, 110, 125, 150, 175, 200]" :key="n" :value="n">
          {{ n }}%
        </option>
      </select>
      <input
        type="search"
        :placeholder="t('preview.officeSearch')"
        :aria-label="t('preview.officeSearch')"
        maxlength="256"
        v-model="query"
        @keydown.enter.prevent="step($event.shiftKey ? -1 : 1)"
        @keydown.esc="query = escapeSearch($event, query)"
      />
      <template v-if="query.trim()">
        <span role="status">{{ results.length ? active + 1 : 0 }} / {{ results.length }}</span>
        <button :aria-label="t('preview.findPrev')" :disabled="!results.length" @click="step(-1)">
          ↑
        </button>
        <button :aria-label="t('preview.findNext')" :disabled="!results.length" @click="step(1)">
          ↓
        </button>
      </template>
    </PreviewToolbar>
    <div
      class="paper desktop-scrollbar"
      ref="area"
      tabindex="0"
      :style="{ fontSize: ((sheet ? 13 : slide ? 18 : 15) * zoom) / 100 + 'px' }"
    >
      <article :key="current" :class="part.kind">
        <p v-if="!part.blocks.length && !pictures.length" class="empty">
          {{ t('preview.noOfficeText') }}
        </p>
        <template v-for="(block, index) in part.blocks" :key="index">
          <component
            v-if="block.tag !== 'table'"
            :is="block.tag === 'li' ? 'p' : block.tag"
            :class="{ bullet: block.tag === 'li' }"
            ><span :data-hit="match(block)">{{ block.text }}</span></component
          >
          <table v-else-if="block.sparse">
            <caption>
              {{
                t('preview.sparseTable')
              }}
            </caption>
            <tbody>
              <template v-for="(row, i) in block.rows" :key="i">
                <tr v-for="[col, cell] in row.cells" :key="col">
                  <th scope="row">
                    {{ block.labels?.[col - 1] ?? columnLabel(col) }}{{ row.index }}
                  </th>
                  <td :data-hit="match(cell)">{{ cell.text }}</td>
                </tr>
              </template>
            </tbody>
          </table>
          <table v-else>
            <thead v-if="sheet">
              <tr>
                <th>#</th>
                <th v-for="col in block.columns" :key="col" scope="col">
                  {{ block.labels?.[col - 1] ?? columnLabel(col) }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, i) in block.rows" :key="i">
                <th v-if="sheet" scope="row">{{ row.index }}</th>
                <td v-for="col in block.columns" :key="col" :data-hit="match(row.cells.get(col))">
                  {{ row.cells.get(col)?.text }}
                </td>
              </tr>
            </tbody>
          </table>
        </template>
        <img
          v-for="url in pictures"
          :key="url"
          :src="url"
          loading="lazy"
          @load="emit('image-ready')"
          alt=""
          @error="pictures = pictures.filter((item) => item !== url)"
        />
      </article>
    </div>
    <footer>
      {{
        hint ||
        t(
          book
            ? 'preview.bookHint'
            : sheet
              ? 'preview.partialSheet'
              : odf
                ? 'preview.odfHint'
                : 'preview.partialOffice',
        )
      }}
    </footer>
  </section>
</template>
<style scoped>
.office {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
select {
  max-width: min(195px, 60cqi);
}
input {
  min-width: 0;
  width: 11em;
  padding: 6px 9px;
  background: var(--meowv-os-hover);
  border-radius: 8px;
}
.paper {
  flex: 1;
  min-height: 95px;
  overflow: auto;
  background: var(--meowv-os-tile);
  user-select: text;
  line-height: 1.65;
}
article {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.epub,
.docx,
.pptx {
  max-width: 78ch;
  margin: 14px auto;
  padding: clamp(16px, 5cqi, 52px);
  background: var(--surface);
  border: 1px solid var(--meowv-os-divider);
  border-radius: 8px;
}
.pptx {
  max-width: 94%;
  min-height: 85%;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.pptx h2 {
  color: var(--meowv-os-accent);
}
h2,
h3,
h4 {
  line-height: 1.35;
  font-weight: 650;
  margin: 1em 0 0.6em;
  scroll-margin-top: 16px;
}
h2 {
  font-size: 1.6em;
}
h3 {
  font-size: 1.3em;
}
h4 {
  font-size: 1.1em;
}
article > :first-child {
  margin-top: 0;
}
p {
  margin: 0.45em 0;
}
.bullet {
  padding-inline-start: 1.2em;
  text-indent: -1em;
}
.bullet::before {
  content: '•';
  margin-inline-end: 0.6em;
}
table {
  border-spacing: 0;
  border-collapse: separate;
  min-width: 100%;
  font-variant-numeric: tabular-nums;
  background: var(--surface);
}
th,
td {
  border-inline-end: 1px solid var(--meowv-os-divider);
  border-bottom: 1px solid var(--meowv-os-divider);
  padding: 0.4em 0.75em;
  text-align: start;
  min-width: 5ch;
  max-width: 42ch;
}
.docx table,
.pptx table {
  border-top: 1px solid var(--meowv-os-divider);
  border-inline-start: 1px solid var(--meowv-os-divider);
  margin-block: 0.8em;
}
.xlsx td {
  min-width: 12ch;
}
th {
  background: var(--surface);
  position: sticky;
  left: 0;
  font-weight: 600;
  text-align: center;
  color: var(--text-secondary);
}
thead th {
  top: 0;
  left: auto;
  z-index: 1;
}
thead th:first-child {
  left: 0;
  z-index: 2;
}
tr:hover {
  background: var(--meowv-os-hover);
}
[data-hit] {
  background: var(--meowv-os-selected);
  scroll-margin: 3em;
}
span[data-hit] {
  border-radius: 3px;
  box-decoration-break: clone;
}
[data-hit='current'] {
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: -2px;
}
footer {
  padding: 6px 12px;
  border-top: 1px solid var(--meowv-os-divider);
  font-size: var(--text-caption-size);
  color: var(--text-muted);
}
article img {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 1em auto;
}
</style>
