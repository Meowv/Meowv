<script setup lang="ts">
import PreviewToolbar from './PreviewToolbar.vue';
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { openBookPreview } from '@/features/books';
import { defaultT as t } from '@/i18n';

const props = defineProps<{ file: File }>();
const emit = defineEmits<{ ready: []; failed: [] }>();
const page = ref(1);
const total = ref(0);
const busy = ref(true);
const zoom = ref(100);
const area = ref<HTMLElement>();
const controller = new AbortController();
const { signal } = controller;
let book: Awaited<ReturnType<typeof openBookPreview>> | undefined;
let current: Awaited<ReturnType<NonNullable<typeof book>['pages']['renderPage']>> | undefined;
function jump(event: Event) {
  const input = event.target as HTMLInputElement;
  const n = Number(input.value);
  input.value = String(page.value);
  if (!busy.value && Number.isInteger(n) && n > 0 && n <= total.value && n !== page.value)
    void show(n);
}
async function show(n: number) {
  if (!book || signal.aborted) return;
  busy.value = true;
  try {
    const next = await book.pages.renderPage(n, { targetWidth: 1600, quality: 'reading', signal });
    if (signal.aborted) return next.dispose();
    current?.dispose();
    current = next;
    area.value!.replaceChildren(next.canvas);
    area.value!.scrollTop = 0;
    page.value = n;
    emit('ready');
  } catch {
    if (!signal.aborted) emit('failed');
  } finally {
    busy.value = false;
  }
}
onMounted(async () => {
  try {
    book = await openBookPreview(props.file, signal);
    if (signal.aborted) return await book.dispose();
    total.value = book.pages.pageCount;
    await show(1);
  } catch {
    if (!signal.aborted) emit('failed');
  }
});
onBeforeUnmount(() => {
  controller.abort();
  current?.dispose();
  void book?.dispose().catch(() => {});
});
</script>
<template>
  <section class="pages" :aria-busy="busy">
    <PreviewToolbar class="controls">
      <button
        class="meowv-os-secondary-button"
        :disabled="busy || page <= 1"
        @click="show(page - 1)"
      >
        {{ t('preview.prevPage') }}
      </button>
      <template v-if="total">
        <input
          type="number"
          :aria-label="t('preview.jumpPage')"
          min="1"
          :max="total"
          :disabled="busy"
          :value="page"
          @change="jump"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
        <span aria-live="polite"
          ><span class="sr-only">{{ page }}</span> / {{ total }}</span
        >
      </template>
      <span v-else role="status">{{ t('preview.loading') }}</span>
      <button
        class="meowv-os-secondary-button"
        :disabled="busy || page >= total"
        @click="show(page + 1)"
      >
        {{ t('preview.nextPage') }}
      </button>
      <select v-model="zoom" :aria-label="t('preview.zoom')">
        <option v-for="value in [75, 100, 125, 150, 200]" :key="value" :value="value">
          {{ value === 100 ? t('preview.fitWidth') : value + '%' }}
        </option>
      </select>
    </PreviewToolbar>
    <div
      ref="area"
      tabindex="0"
      class="sheet desktop-scrollbar"
      :style="{ '--width': zoom + '%' }"
    ></div>
  </section>
</template>
<style scoped>
.pages {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.controls input {
  width: 6ch;
  min-height: 30px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 7px;
  text-align: center;
}
.sheet {
  overflow: auto;
  flex: 1;
  padding: 12px;
  background: var(--meowv-os-tile);
}
.sheet :deep(canvas) {
  display: block;
  margin: auto;
  width: var(--width);
  height: auto;
  box-shadow: 0 2px 12px #0002;
}
</style>
