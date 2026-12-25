<script setup lang="ts">
import { escapeSearch } from '../shared/keyboard';
import { ref, computed } from 'vue';
import { defaultT as t } from '@/i18n';
const props = defineProps<{ rows: string[][]; name: string }>();
const filter = ref('');
const column = ref(-1);
const order = ref(1);
const cols = computed(() => Math.max(...props.rows.map((row) => row.length)));
const collator = new Intl.Collator(undefined, { numeric: true });
const visible = computed(() => {
  const needle = filter.value.toLowerCase();
  const result = props.rows
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => row.some((cell) => cell.toLowerCase().includes(needle)));
  const c = column.value;
  if (c >= 0) result.sort((a, b) => order.value * collator.compare(a.row[c] ?? '', b.row[c] ?? ''));
  return result;
});
function sort(index: number) {
  if (column.value === index && order.value === -1) {
    column.value = -1;
    return;
  }
  order.value = column.value === index ? -1 : 1;
  column.value = index;
}
</script>
<template>
  <div class="filters">
    <input
      type="search"
      v-model="filter"
      @keydown.esc="filter = escapeSearch($event, filter)"
      :placeholder="t('preview.filter')"
      :aria-label="t('preview.filter')"
    /><span role="status">{{ t('preview.tableSize', { rows: visible.length, cols }) }}</span>
  </div>
  <table class="csv" :aria-label="name" tabindex="0">
    <thead>
      <tr>
        <th>#</th>
        <th
          v-for="j in cols"
          :key="j"
          :aria-sort="column === j - 1 ? (order === 1 ? 'ascending' : 'descending') : 'none'"
        >
          <button :aria-label="t('preview.sortColumn', { index: j })" @click="sort(j - 1)">
            {{ j }}{{ column === j - 1 ? (order === 1 ? ' ↑' : ' ↓') : '' }}
          </button>
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="{ row, i } in visible" :key="i">
        <th scope="row">{{ i + 1 }}</th>
        <td v-for="(cell, j) in row" :key="j">{{ cell }}</td>
      </tr>
    </tbody>
  </table>
</template>
<style scoped>
.filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 8px;
  font-size: 13px;
}
input {
  background: var(--meowv-os-hover);
  border-radius: 8px;
  padding: 6px 10px;
  max-width: 100%;
}
button {
  min-width: 40px;
}
tbody tr:hover {
  background: var(--meowv-os-hover);
}
.csv {
  border-collapse: collapse;
  user-select: text;
  font-size: var(--text-body-size);
  font-variant-numeric: tabular-nums;
}
.csv td,
.csv th {
  padding: 6px 12px;
  border: 1px solid var(--meowv-os-divider);
  white-space: pre-wrap;
  min-width: 5ch;
  max-width: 48ch;
  overflow-wrap: anywhere;
}
.csv th {
  background: var(--meowv-os-tile);
  color: var(--text-muted);
}
</style>
