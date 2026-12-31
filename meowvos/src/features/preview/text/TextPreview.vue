<script setup lang="ts">
import { escapeSearch } from '../shared/keyboard';
import { lazyPreview } from '../lazyPreview';
import { watch, computed, ref, shallowRef, onBeforeUnmount } from 'vue';
import { searchSegments } from './textSearch';
import type { PreviewEncoding } from '@/core/files/preview';
import TreeView from './TreeView.vue';
import DataTable from './DataTable.vue';
import { defaultT as t } from '@/i18n';
import { structuredText } from './structured';
import PreviewToolbar from '../shared/PreviewToolbar.vue';
import { UiIcon } from '@/shared/icons';

import { useLocalPreference } from '@/shared/composables/useLocalPreference';

const RichTextPreview = lazyPreview(() => import('./RichTextPreview.vue'));
const props = defineProps<{
  loadSegments?: (signal: AbortSignal) => Promise<string[] | undefined>;
  encoding: PreviewEncoding;
  encodingError?: boolean;
  name: string;
  currentText: string;
  pagedText: boolean;
  textIndex: number;
  textLoading: boolean;
  canReadNext: boolean;
  complete: boolean;
}>();
const emit = defineEmits<{
  selectSegment: [index: number];
  encoding: [value: PreviewEncoding];
  next: [];
  previous: [];
}>();
const wrap = useLocalPreference('preview-wrap', true, (v) => typeof v === 'boolean');
const raw = ref(false);

const structured = computed(() =>
  props.complete || props.textIndex === 0
    ? structuredText(props.name, props.currentText, props.complete)
    : undefined,
);
const query = ref('');
const hit = ref(0);
const active = ref<HTMLElement>();
const size = ref(14);
const numbers = ref(false);
const copied = ref('');
const tree = ref(!!structured.value?.lines);
const plain = computed(
  () => raw.value || (!tree.value && !structured.value?.rows && !structured.value?.format),
);
const segments = shallowRef<string[]>();
let loading: AbortController | undefined;
onBeforeUnmount(() => loading?.abort());
async function searchAll() {
  if (segments.value) {
    segments.value = undefined;
    hit.value = 0;
    return;
  }
  const controller = new AbortController();
  loading = controller;
  const result = await props.loadSegments?.(controller.signal);
  if (!controller.signal.aborted && query.value && result) {
    hit.value = 0;
    segments.value = result;
  }
}
watch(
  () => props.encoding,
  () => {
    segments.value = undefined;
    tree.value = !!structured.value?.lines;
    query.value = '';
  },
);

const content = computed(() => (!raw.value && structured.value?.pretty) || props.currentText);
const matches = shallowRef<number[]>([]);
const searching = ref(false);
watch([query, () => segments.value ?? content.value], ([needle, source], _, cleanup) => {
  const scan = searchSegments(typeof source === 'string' ? [source] : source, needle);
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(timer));
  matches.value = [];
  function advance() {
    // 每轮最多查四段，让输入、翻页及切换文件有机会中断旧搜索。
    for (let i = 0; i < 4; i++) {
      const step = scan.next();
      if (step.done) {
        matches.value = step.value;
        searching.value = false;
        return;
      }
    }
    searching.value = true;
    timer = setTimeout(advance, 0);
  }
  advance();
});
const selection = computed(() => {
  let pos = matches.value[hit.value];
  if (pos === undefined) return;
  const pages = segments.value;
  let index = 0;
  if (pages) {
    while (index < pages.length - 1 && pos >= pages[index].length) pos -= pages[index++].length;
  }
  return { index, pos };
});
watch(selection, (value) => {
  if (segments.value && value) emit('selectSegment', value.index);
});
const offset = computed(() => selection.value?.pos);
const displayed = computed(() => {
  if (!selection.value || !segments.value) return content.value;
  const { index, pos } = selection.value;
  const page = segments.value[index];
  // 跨段命中时补齐尾部字符，不改变缓存的分段或复制内容。
  return page + query.value.slice(page.length - pos);
});
function step(delta: number) {
  if (matches.value.length)
    hit.value = (hit.value + matches.value.length + delta) % matches.value.length;
}
watch(query, (value) => {
  if (!value) {
    loading?.abort();
    segments.value = undefined;
  }
  if (value && structured.value) {
    tree.value = false;
    raw.value = true;
  }
  hit.value = 0;
});
watch(
  () => props.textIndex,
  () => {
    copied.value = '';
    if (!segments.value) hit.value = 0;
  },
);
watch([() => props.encoding, raw], () => {
  hit.value = 0;
  copied.value = '';
  if (!raw.value) query.value = '';
});
watch(
  [offset, query, content],
  () => active.value?.scrollIntoView?.({ block: 'center', inline: 'center' }),
  { flush: 'post' },
);
async function copy() {
  const value = content.value;
  try {
    await navigator.clipboard.writeText(value);
    if (content.value === value) copied.value = t('preview.copied');
  } catch {
    copied.value = t('preview.copyFailed');
  }
}
function selectEncoding(event: Event) {
  const node = event.target as HTMLSelectElement;
  emit('encoding', node.value as PreviewEncoding);
  node.value = props.encoding;
}
const lines = computed(() => {
  const text = content.value;
  let count = 1;
  for (let i = text.indexOf('\n'); i !== -1 && count <= 5000; i = text.indexOf('\n', i + 1))
    count++;
  return count;
});
</script>
<template>
  <PreviewToolbar class="text-tools">
    <button
      v-if="structured"
      @click="
        tree = !!structured.lines;
        raw = !raw;
      "
    >
      {{
        t(
          raw
            ? structured.format
              ? 'preview.render'
              : structured.rows
                ? 'preview.table'
                : 'preview.pretty'
            : 'preview.raw',
        )
      }}
    </button>
    <button v-if="structured?.tree && !raw" :aria-pressed="tree" @click="tree = !tree">
      {{ t('preview.tree') }}
    </button>
    <button
      type="button"
      v-if="pagedText && !segments"
      :disabled="textIndex < 1"
      @click="emit('previous')"
    >
      {{ t('preview.previousText') }}
    </button>
    <button
      type="button"
      v-if="pagedText && !segments"
      :disabled="!canReadNext || textLoading"
      @click="emit('next')"
    >
      {{ t('preview.nextText') }}
    </button>
    <input
      v-model="query"
      type="search"
      maxlength="256"
      :placeholder="t('preview.findText')"
      :aria-label="t('preview.findText')"
      @keydown.enter.prevent="step($event.shiftKey ? -1 : 1)"
      @keydown.esc="query = escapeSearch($event, query)"
    />
    <button
      v-if="query && pagedText"
      :disabled="textLoading"
      :aria-pressed="!!segments"
      @click="searchAll"
    >
      {{ t(textLoading ? 'preview.loading' : 'preview.allSegments') }}
    </button>
    <template v-if="query"
      ><span v-if="searching" role="status">{{ t('preview.loading') }}</span
      ><span v-else role="status"
        >{{ matches.length ? hit + 1 : 0 }} /
        {{ matches.length === 10001 ? '10000+' : matches.length }}</span
      >
      <button
        :aria-label="t('preview.findPrev')"
        :title="t('preview.findPrev')"
        :disabled="!matches.length"
        @click="step(-1)"
      >
        <UiIcon name="chevron-up" :size="16" />
      </button>
      <button
        :aria-label="t('preview.findNext')"
        :title="t('preview.findNext')"
        :disabled="!matches.length"
        @click="step(1)"
      >
        <UiIcon name="chevron-down" :size="16" /></button
    ></template>
    <template #more>
      <button
        v-if="plain"
        type="button"
        :aria-pressed="wrap"
        @click="
          wrap = !wrap;
          if (wrap) numbers = false;
        "
      >
        {{ t('preview.wrap') }}
      </button>
      <select
        :value="encoding"
        :disabled="textLoading"
        :aria-label="t('preview.encoding')"
        @change="selectEncoding"
      >
        <option
          v-for="enc in ['utf-8', 'utf-16le', 'utf-16be', 'gb18030', 'big5', 'shift_jis']"
          :key="enc"
          :value="enc"
        >
          {{ enc.toUpperCase() }}
        </option>
      </select>
      <template v-if="plain">
        <select v-model="size" :aria-label="t('preview.fontSize')">
          <option v-for="n in [12, 14, 16, 18, 20, 24]" :key="n" :value="n">{{ n }} px</option>
        </select>
        <button
          v-if="lines <= 5000"
          :aria-pressed="numbers"
          @click="
            numbers = !numbers;
            if (numbers) wrap = false;
          "
        >
          {{ t('preview.lineNumbers') }}
        </button>
      </template>
      <button @click="copy">{{ copied || t('preview.copy') }}</button>
    </template>
  </PreviewToolbar>
  <p v-if="complete && !currentText" role="status">{{ t('preview.emptyText') }}</p>
  <p
    v-if="
      pagedText &&
      !structured &&
      /\.(jsonc?|xml|html?|xhtml|xslt?|[ct]sv|md|markdown|mmd|mermaid)$/i.test(name)
    "
    role="status"
  >
    {{ t('preview.segmentRaw') }}
  </p>
  <p v-if="encodingError" role="status">{{ t('preview.encodingError') }}</p>
  <p
    v-if="
      complete &&
      currentText &&
      !structured &&
      /\.(jsonc?|jsonl|ndjson|srt|vtt|xml|[ct]sv)$/i.test(name)
    "
    role="status"
  >
    {{ t('preview.parseError') }}
  </p>
  <p v-if="structured?.sampled && !raw" role="status">
    {{ t('preview.sampled', { count: structured.rows?.length ?? 0 }) }}
  </p>
  <p v-if="structured && !raw && /\.jsonc$/i.test(name)" role="status">
    {{ t('preview.noComments') }}
  </p>
  <RichTextPreview
    v-if="structured?.format && !raw"
    :key="encoding"
    :format="structured.format"
    :text="currentText"
  />
  <TreeView v-else-if="tree && structured?.tree && !raw" :nodes="structured.tree" :key="encoding" />
  <DataTable v-else-if="structured?.rows && !raw" :rows="structured.rows" :name="name" />
  <div v-else class="source" :style="{ fontSize: size + 'px' }">
    <div v-if="numbers && lines <= 5000" aria-hidden="true" class="lines">
      {{ Array.from({ length: lines }, (_, i) => i + 1).join('\n') }}
    </div>
    <pre
      class="plain-text"
      tabindex="0"
      :aria-label="name"
      :data-wrap="wrap"
    ><template v-if="offset!==undefined">{{displayed.slice(0,offset)}}<mark ref="active">{{displayed.slice(offset,offset+query.length)}}</mark>{{displayed.slice(offset+query.length)}}</template><template v-else>{{content}}</template></pre>
  </div>
</template>
<style scoped>
.text-tools {
  position: sticky;
  top: 0;
  z-index: 1;
}
.source {
  display: flex;
  line-height: 1.8;
  font-family: var(--font-mono);
}
.lines {
  white-space: pre;
  text-align: right;
  padding: clamp(16px, 3cqi, 32px) 0 0 12px;
  color: var(--text-muted);
  user-select: none;
}
input {
  width: 10em;
  min-width: 0;
  background: var(--meowv-os-hover);
  padding: 5px 8px;
  border-radius: 8px;
}
mark {
  background: #f8d96b;
  color: #222;
}
.plain-text:focus-visible {
  background-color: var(--meowv-os-hover);
}
.plain-text {
  line-height: 1.8;
  margin: 0;
  padding: clamp(16px, 3cqi, 32px);
  font-family: var(--font-mono);
  font-size: inherit;
  flex: 1;
  min-width: 0;
  user-select: text;
  white-space: pre;
}
.plain-text[data-wrap='true'] {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
