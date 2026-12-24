<script setup lang="ts">
import { watch, computed, ref, defineAsyncComponent } from 'vue';
import type { PreviewEncoding } from '@/core/files/preview';
import DataTable from './DataTable.vue';
import { defaultT as t } from '@/i18n';
import { structuredText } from './structured';
import PreviewToolbar from './PreviewToolbar.vue';

import { useLocalPreference } from '@/shared/composables/useLocalPreference';

const RichTextPreview = defineAsyncComponent(() => import('./RichTextPreview.vue'));
const props = defineProps<{
  encoding: PreviewEncoding;
  name: string;
  currentText: string;
  pagedText: boolean;
  textIndex: number;
  textLoading: boolean;
  canReadNext: boolean;
  complete: boolean;
}>();
const emit = defineEmits<{ encoding: [value: PreviewEncoding]; next: []; previous: [] }>();
const wrap = useLocalPreference('preview-wrap', true, (v) => typeof v === 'boolean');
const raw = ref(false);

const structured = computed(() =>
  props.complete ? structuredText(props.name, props.currentText) : undefined,
);
const query = ref('');
const hit = ref(0);
const active = ref<HTMLElement>();
const size = ref(14);
const numbers = ref(false);
const copied = ref('');
const plain = computed(() => raw.value || (!structured.value?.rows && !structured.value?.format));
const content = computed(() => (!raw.value && structured.value?.pretty) || props.currentText);
const matches = computed(() => {
  const offsets: number[] = [];
  if (query.value) {
    const text = content.value;
    for (
      let i = text.indexOf(query.value);
      i !== -1;
      i = text.indexOf(query.value, i + query.value.length)
    )
      offsets.push(i);
  }
  return offsets;
});
const offset = computed(() => matches.value[hit.value]);
function step(delta: number) {
  if (matches.value.length)
    hit.value = (hit.value + matches.value.length + delta) % matches.value.length;
}
watch(query, (value) => {
  if (value && structured.value) raw.value = true;
  hit.value = 0;
});
watch([() => props.textIndex, () => props.encoding, raw], () => {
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
const lines = computed(() => content.value.split('\n').length);
</script>
<template>
  <PreviewToolbar class="text-tools">
    <button v-if="structured" class="meowv-os-secondary-button" @click="raw = !raw">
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
    <button
      v-if="raw || (!structured?.rows && !structured?.format)"
      type="button"
      class="meowv-os-secondary-button"
      :aria-pressed="wrap"
      @click="
        wrap = !wrap;
        if (wrap) numbers = false;
      "
    >
      {{ t('preview.wrap') }}
    </button>
    <button
      type="button"
      class="meowv-os-secondary-button"
      v-if="pagedText"
      :disabled="textIndex < 1"
      @click="emit('previous')"
    >
      {{ t('preview.previousText') }}
    </button>
    <button
      type="button"
      class="meowv-os-secondary-button"
      v-if="pagedText"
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
      @keydown.esc.stop="query = ''"
    />
    <template v-if="query"
      ><span role="status">{{ matches.length ? hit + 1 : 0 }} / {{ matches.length }}</span>
      <button :aria-label="t('preview.findPrev')" :disabled="!matches.length" @click="step(-1)">
        ↑
      </button>
      <button :aria-label="t('preview.findNext')" :disabled="!matches.length" @click="step(1)">
        ↓
      </button></template
    >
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
  </PreviewToolbar>
  <p
    v-if="complete && currentText && !structured && /\.(json|xml|[ct]sv)$/i.test(name)"
    role="status"
  >
    {{ t('preview.parseError') }}
  </p>
  <RichTextPreview
    v-if="structured?.format && !raw"
    :key="encoding"
    :format="structured.format"
    :text="currentText"
  />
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
    ><template v-if="offset!==undefined">{{content.slice(0,offset)}}<mark ref="active">{{content.slice(offset,offset+query.length)}}</mark>{{content.slice(offset+query.length)}}</template><template v-else>{{content}}</template></pre>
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
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: -2px;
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
