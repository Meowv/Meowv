<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import ToolSplitView from '../../components/ToolSplitView.vue';
import { useToolCommands, useSelectedAction } from '../../session/commands';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { inlineSpans } from '../text-json-diff/diff';

const ERROR_KEY = 'tools-s2t-error';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  action?: string;
  id?: string;
  shown?: boolean;
  draft: Record<string, string>;
}>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
d.text ??= '';
d.result ??= '';
d.dir ??= 's2t';
useSelectedAction(props, () => d.dir || 's2t');

type ConverterFn = (input: string) => string;
let cached: { s2t: ConverterFn; t2s: ConverterFn } | undefined;
let loading: Promise<{ s2t: ConverterFn; t2s: ConverterFn }> | undefined;

function getConverters() {
  if (cached) return Promise.resolve(cached);
  loading ??= import('opencc-js').then(({ Converter }) => {
    cached = {
      s2t: Converter({ from: 'cn', to: 'tw' }),
      t2s: Converter({ from: 'tw', to: 'cn' }),
    };
    return cached;
  });
  return loading;
}

const output = ref(d.result || ''),
  snapshot = ref(d.text),
  busy = ref(false),
  copied = ref(false),
  highlight = ref(d.highlight !== '0');
let timer: ReturnType<typeof setTimeout> | undefined,
  seq = 0,
  copyTimer: ReturnType<typeof setTimeout> | undefined;

const spans = computed(() =>
  highlight.value && snapshot.value && output.value
    ? inlineSpans(snapshot.value, output.value, 'character', {}).rightSpans
    : [{ text: output.value, changed: false }],
);

async function run() {
  const text = d.text,
    dir = d.dir === 't2s' ? 't2s' : 's2t';
  if (!text) {
    output.value = '';
    d.result = '';
    dismissToastKey(ERROR_KEY);
    return;
  }
  const id = ++seq;
  busy.value = true;
  try {
    const converters = await getConverters();
    if (id !== seq) return;
    const next = converters[dir](text);
    output.value = next;
    snapshot.value = text;
    d.result = next;
    dismissToastKey(ERROR_KEY);
  } catch {
    if (id === seq)
      showToast('本地词库加载失败，请稍后重试', {
        kind: 'error',
        key: ERROR_KEY,
        action: { label: '重试', run: () => void run() },
      });
  } finally {
    if (id === seq) busy.value = false;
  }
}

watch(
  () => [d.text, d.dir],
  () => {
    d.highlight = highlight.value ? '1' : '0';
    emit('dirty', !!d.text);
    seq++;
    busy.value = false;
    clearTimeout(timer);
    timer = setTimeout(() => void run(), 120);
  },
  { immediate: true },
);
watch(highlight, (value) => (d.highlight = value ? '1' : '0'));
void run();

onBeforeUnmount(() => {
  clearTimeout(timer);
  clearTimeout(copyTimer);
  dismissToastKey(ERROR_KEY);
  seq++;
});

function swap() {
  d.dir = d.dir === 's2t' ? 't2s' : 's2t';
  if (output.value && snapshot.value === d.text) d.text = output.value;
}
function clear() {
  d.text = '';
  output.value = '';
  snapshot.value = '';
  d.result = '';
}
async function copyResult() {
  if (!output.value) return;
  try {
    await navigator.clipboard.writeText(output.value);
    copied.value = true;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copied.value = false), 1500);
  } catch {
    showToast('复制失败，请手动选择复制', { kind: 'error', key: 'tools-s2t-copy-error' });
  }
}

const sourceChars = computed(() => Array.from(d.text).length),
  resultChars = computed(() => Array.from(output.value).length);
const track = useToolCommands(props, () => [
  ['s2t', '简转繁', () => (d.dir = 's2t')],
  ['t2s', '繁转简', () => (d.dir = 't2s')],
  ['highlight', '标注差异', () => (highlight.value = !highlight.value)],
  ['swap', '交换', swap, !!output.value],
  ['copy-result', '复制结果', copyResult, !!output.value, 'edit'],
  ['clear', '清空内容', clear, !!d.text, 'edit'],
]);
watch(
  () => props.action,
  (a) => {
    if (a) d.dir = a === 's2t' ? 's2t' : 't2s';
  },
  { immediate: true },
);
watch(
  () => [d.text, d.dir],
  () => {
    if (d.text) track(d.dir);
  },
);
</script>

<template>
  <div class="bar">
    <div class="seg" role="group" aria-label="转换方向">
      <button :aria-pressed="d.dir === 's2t'" @click="d.dir = 's2t'">简体中文</button>
      <button aria-label="交换简繁方向" title="交换输入与结果" @click="swap">
        <UiIcon name="swap" :size="18" />
      </button>
      <button :aria-pressed="d.dir === 't2s'" @click="d.dir = 't2s'">繁体中文</button>
    </div>
    <small>{{ d.dir === 's2t' ? '简转繁' : '繁转简' }}</small>
  </div>
  <ToolSplitView sync>
    <section class="tool-card text-area-card">
      <div class="tool-card-head">
        <span>原文</span>
        <div class="bar">
          <button type="button" :disabled="!d.text" aria-label="清空" title="清空" @click="clear">
            <UiIcon name="delete" :size="18" />
          </button>
        </div>
      </div>
      <textarea
        aria-label="简繁转换原文"
        v-model="d.text"
        placeholder="输入中文，结果实时转换…"
        spellcheck="false"
      />
      <small class="hint">{{ sourceChars }} 字</small>
    </section>
    <template #right
      ><section class="tool-card text-area-card">
        <div class="tool-card-head">
          <span>转换结果</span>
          <div class="bar">
            <label style="font-weight: normal; font-size: var(--text-caption-size)">
              <input v-model="highlight" type="checkbox" />标出差异字
            </label>
            <button
              type="button"
              :disabled="!output"
              aria-label="复制结果"
              title="复制结果"
              @click="copyResult"
            >
              <UiIcon :name="copied ? 'confirm' : 'copy'" :size="18" />
            </button>
          </div>
        </div>
        <div
          class="result-box"
          :class="{ placeholder: !output }"
          tabindex="0"
          aria-label="转换结果"
        >
          <template v-if="output">
            <span
              v-for="(seg, i) in spans"
              :key="i"
              :class="{ changed: seg.changed && highlight }"
              >{{ seg.text }}</span
            >
          </template>
          <span v-else>结果实时显示</span>
        </div>
        <small class="hint">{{ resultChars }} 字{{ busy ? ' · 转换中…' : '' }}</small>
      </section></template
    ></ToolSplitView
  >

  <footer v-if="sourceChars > 50000" class="tool-statusbar">
    <span class="hint">长文本已实时转换，可分段校对</span>
  </footer>
</template>

<style scoped>
textarea,
.result-box {
  font-family: inherit;
  flex: 1;
  min-height: 120px;
  padding: 12px;
  border-radius: var(--radius-control);
  background: var(--surface);
  overflow: auto;
  user-select: text;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--text-body-size);
  line-height: 1.75;
}
.result-box.placeholder {
  color: var(--text-muted);
}
.result-box .changed {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  border-bottom: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
  border-radius: 2px;
}
</style>
