<script setup lang="ts">
import { computed, ref, defineAsyncComponent } from 'vue';
import { defaultT as t } from '@/i18n';
import { structuredText } from './structured';
import PreviewToolbar from './PreviewToolbar.vue';

import { useLocalPreference } from '@/shared/composables/useLocalPreference';

const RichTextPreview = defineAsyncComponent(() => import('./RichTextPreview.vue'));
const props = defineProps<{
  name: string;
  currentText: string;
  pagedText: boolean;
  textIndex: number;
  textLoading: boolean;
  canReadNext: boolean;
  complete: boolean;
}>();
const emit = defineEmits<{ next: []; previous: [] }>();
const wrap = useLocalPreference('preview-wrap', true, (v) => typeof v === 'boolean');
const raw = ref(false);

const structured = computed(() =>
  props.complete ? structuredText(props.name, props.currentText) : undefined,
);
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
      @click="wrap = !wrap"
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
  </PreviewToolbar>
  <RichTextPreview
    v-if="structured?.format && !raw"
    :format="structured.format"
    :text="currentText"
  />
  <table v-else-if="structured?.rows && !raw" class="csv" :aria-label="name" tabindex="0">
    <tbody>
      <tr v-for="(row, i) in structured.rows" :key="i">
        <th scope="row">{{ i + 1 }}</th>
        <td v-for="(cell, j) in row" :key="j">{{ cell }}</td>
      </tr>
    </tbody>
  </table>
  <pre v-else class="plain-text" tabindex="0" :aria-label="name" :data-wrap="wrap">{{
    (!raw && structured?.json) || currentText
  }}</pre>
</template>
<style scoped>
.text-tools {
  position: sticky;
  top: 0;
  z-index: 1;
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
.plain-text:focus-visible {
  outline: 2px solid var(--meowv-os-accent);
  outline-offset: -2px;
}
.plain-text {
  line-height: 1.8;
  margin: 0;
  padding: clamp(16px, 3cqi, 32px);
  font-family: var(--font-mono);
  font-size: 14px;
  user-select: text;
  white-space: pre;
}
.plain-text[data-wrap='true'] {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
