<script setup lang="ts">
import { defaultT } from '@/i18n';
import { computed, ref, nextTick, watch } from 'vue';
import hljs from 'highlight.js/lib/core';
import jsonLanguage from 'highlight.js/lib/languages/json';

hljs.registerLanguage('json', jsonLanguage);

const value = defineModel<string>({ default: '' });
const props = withDefaults(
  defineProps<{
    errorLine?: number;
    placeholder?: string;
    ariaLabel?: string;
    readonly?: boolean;
  }>(),
  { placeholder: '', readonly: false },
);
const emit = defineEmits<{ cursor: [{ line: number; column: number }] }>();

const area = ref<HTMLTextAreaElement>(),
  pre = ref<HTMLPreElement>(),
  gutter = ref<HTMLElement>();

const position = ref(0),
  fold = ref<{ start: number; end: number }>();
watch(value, () => {
  fold.value = undefined;
});
const pairs = computed(() => {
  const stack: number[] = [],
    pairs = new Map<number, number>();
  for (const m of value.value.matchAll(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[{}\[\]]/g)) {
    const c = m[0];
    if (c === '{' || c === '[') stack.push(m.index);
    else if (c === '}' || c === ']') {
      const start = stack.pop();
      if (start !== undefined && (value.value[start] === '{' ? '}' : ']') === c) {
        pairs.set(start, m.index);
        pairs.set(m.index, start);
      }
    }
  }
  return pairs;
});
const match = computed(() => {
  const at = pairs.value.has(position.value) ? position.value : position.value - 1;
  const other = pairs.value.get(at);
  if (other === undefined) return;
  return { start: Math.min(at, other), end: Math.max(at, other) };
});
const displayed = computed(() =>
  fold.value
    ? value.value.slice(0, fold.value.start + 1) + ' … ' + value.value.slice(fold.value.end)
    : value.value,
);
function indent(e: KeyboardEvent) {
  const el = area.value;
  if (!el || props.readonly || e.isComposing || fold.value) return;
  e.preventDefault();
  const before = value.value.slice(0, el.selectionStart);
  const space = before.split('\n').at(-1)?.match(/^\s*/)?.[0] ?? '';
  const open = /[[{]\s*$/.test(before);
  const next = '\n' + space + (open ? '  ' : '');
  const rest = value.value.slice(el.selectionEnd);
  value.value = before + next + (open && /^[}\]]/.test(rest) ? '\n' + space : '') + rest;
  void nextTick(() => {
    el.setSelectionRange(before.length + next.length, before.length + next.length);
    reportCursor();
    syncScroll();
  });
}
async function findText(q: string) {
  fold.value = undefined;
  await nextTick();
  const el = area.value;
  if (!el || !q) return false;
  let i = value.value.indexOf(q, el.selectionEnd);
  if (i < 0) i = value.value.indexOf(q);
  if (i < 0) return false;
  await focusLine(
    value.value.slice(0, i).split('\n').length,
    i - value.value.lastIndexOf('\n', i - 1),
  );
  el.setSelectionRange(i, i + q.length);
  return true;
}
const highlighted = computed(() => {
  const text = displayed.value;
  return (
    hljs.highlight(text, { language: 'json', ignoreIllegals: true }).value +
    (text.endsWith('\n') || !text ? ' \n' : '\n ')
  );
});
const lineNumbers = computed(() => {
  const count = Math.max(1, displayed.value.split('\n').length);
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
  position.value = pos;
  const before = displayed.value.slice(0, pos);
  const lines = before.split('\n');
  emit('cursor', { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 });
}

async function focusLine(line: number, column = 1) {
  fold.value = undefined;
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

defineExpose({ focusLine, findText });
</script>
<template>
  <div class="code-area">
    <button
      v-if="fold || match"
      class="pair"
      @mousedown.prevent
      @click="fold = fold ? undefined : match"
    >
      {{
        fold
          ? defaultT('tools.expandAndEdit')
          : defaultT('tools.collapse') + (match!.start + 1) + ' ↔ ' + (match!.end + 1)
      }}
    </button>
    <div ref="gutter" class="code-gutter" aria-hidden="true">
      <div v-for="n in lineNumbers" :key="n" :class="{ bad: !fold && n === errorLine }">
        {{ n }}
      </div>
    </div>
    <div class="code-stack">
      <pre
        ref="pre"
        class="code-highlight"
        aria-hidden="true"
      ><code v-html="highlighted"></code></pre>
      <textarea
        ref="area"
        :value="displayed"
        @keydown.enter="indent"
        class="code-input"
        :placeholder="props.placeholder"
        :aria-label="props.ariaLabel ?? defaultT('tools.json')"
        :readonly="props.readonly || !!fold"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        autocorrect="off"
        wrap="off"
        @scroll="syncScroll"
        @input="
          value = ($event.target as HTMLTextAreaElement).value;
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
.bad {
  background: #d5434340;
  color: light-dark(#b72929, #ff9e9e);
}
.pair {
  position: absolute;
  right: 14px;
  bottom: 12px;
  z-index: 1;
  font-size: var(--text-caption-size);
}
.code-area {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 140px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: var(--radius-control);
  background: var(--surface);
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--text-control-size);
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
  background-color: var(--meowv-os-hover);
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
