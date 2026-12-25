<script setup lang="ts">
import { computed, ref, nextTick } from 'vue';
import hljs from 'highlight.js/lib/core';
import jsonLanguage from 'highlight.js/lib/languages/json';

hljs.registerLanguage('json', jsonLanguage);

const value = defineModel<string>({ default: '' });
const props = withDefaults(
  defineProps<{ placeholder?: string; ariaLabel?: string; readonly?: boolean }>(),
  { placeholder: '', ariaLabel: 'JSON 编辑器', readonly: false },
);
const emit = defineEmits<{ cursor: [{ line: number; column: number }] }>();

const area = ref<HTMLTextAreaElement>(),
  pre = ref<HTMLPreElement>(),
  gutter = ref<HTMLElement>();

const highlighted = computed(() => {
  const text = value.value || '';
  return (
    hljs.highlight(text, { language: 'json', ignoreIllegals: true }).value +
    (text.endsWith('\n') || !text ? ' \n' : '\n ')
  );
});
const lineNumbers = computed(() => {
  const count = Math.max(1, value.value.split('\n').length);
  return Array.from({ length: count }, (_, i) => i + 1);
});

function syncScroll() {
  if (!area.value) return;
  if (pre.value) {
    pre.value.scrollTop = area.value.scrollTop;
    pre.value.scrollLeft = area.value.scrollLeft;
  }
  if (gutter.value) gutter.value.scrollTop = area.value.scrollTop;
}

function reportCursor() {
  if (!area.value) return;
  const pos = area.value.selectionStart;
  const before = value.value.slice(0, pos);
  const lines = before.split('\n');
  emit('cursor', { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 });
}

async function focusLine(line: number, column = 1) {
  await nextTick();
  const el = area.value;
  if (!el) return;
  const lines = value.value.split('\n');
  let offset = 0;
  for (let i = 0; i < Math.min(line - 1, lines.length); i++) offset += lines[i]!.length + 1;
  const col = Math.max(0, Math.min((lines[line - 1] ?? '').length, column - 1));
  const start = offset + col;
  el.focus({ preventScroll: true });
  el.setSelectionRange(start, start);
  el.scrollTop = Math.max(0, (line - 3) * 20);
  syncScroll();
  reportCursor();
}

defineExpose({ focusLine });
</script>
<template>
  <div class="code-area">
    <div ref="gutter" class="code-gutter" aria-hidden="true">
      <div v-for="n in lineNumbers" :key="n">{{ n }}</div>
    </div>
    <div class="code-stack">
      <pre
        ref="pre"
        class="code-highlight"
        aria-hidden="true"
      ><code v-html="highlighted"></code></pre>
      <textarea
        ref="area"
        v-model="value"
        class="code-input"
        :placeholder="props.placeholder"
        :aria-label="props.ariaLabel"
        :readonly="props.readonly"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        autocorrect="off"
        wrap="off"
        @scroll="syncScroll"
        @input="
          syncScroll();
          reportCursor();
        "
        @keyup="reportCursor"
        @click="reportCursor"
        @focus="reportCursor"
        @select="reportCursor"
      />
    </div>
  </div>
</template>
<style scoped>
.code-area {
  display: flex;
  flex: 1;
  min-height: 140px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-control);
  background: var(--field);
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 20px;
}
.code-gutter {
  flex: none;
  width: 44px;
  padding: 12px 8px 12px 0;
  border-right: 1px solid var(--meowv-os-divider);
  color: var(--text-muted);
  text-align: right;
  user-select: none;
  overflow: hidden;
  background: color-mix(in srgb, var(--field) 92%, var(--text) 3%);
}
.code-gutter > div {
  height: 20px;
}
.code-stack {
  position: relative;
  flex: 1;
  min-width: 0;
}
.code-highlight,
.code-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 12px;
  border: 0;
  font: inherit;
  line-height: 20px;
  letter-spacing: 0;
  tab-size: 2;
  white-space: pre;
  overflow: auto;
  overflow-wrap: normal;
  resize: none;
  border-radius: 0;
  background: transparent !important;
}
.code-highlight {
  pointer-events: none;
  color: var(--text);
}
.code-highlight :deep(code) {
  font: inherit;
  background: transparent;
  padding: 0;
}
.code-input {
  color: transparent;
  caret-color: var(--text);
}
.code-input::selection {
  background: color-mix(in srgb, var(--accent, var(--meowv-os-accent)) 24%, transparent);
  color: transparent;
}
.code-input::placeholder {
  color: var(--text-muted);
}
.code-input:focus {
  outline: none;
}
.code-area:focus-within {
  border-color: var(--accent, var(--meowv-os-accent));
}
.code-highlight :deep(.hljs-keyword),
.code-highlight :deep(.hljs-literal) {
  color: light-dark(#8f3089, #e5a8fa);
}
.code-highlight :deep(.hljs-string),
.code-highlight :deep(.hljs-number) {
  color: light-dark(#136d47, #82d5af);
}
.code-highlight :deep(.hljs-attr) {
  color: var(--accent, var(--meowv-os-accent));
}
.code-highlight :deep(.hljs-comment) {
  color: var(--text-muted);
}
</style>
