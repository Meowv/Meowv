<script setup lang="ts">
import { defaultT } from '@/i18n';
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
      showToast(defaultT('tools.simplified-traditional-converter.localDictionaryFailedToLoadTry'), {
        kind: 'error',
        key: ERROR_KEY,
        action: { label: defaultT('common.retry'), run: () => void run() },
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
    showToast(defaultT('tools.simplified-traditional-converter.copyFailedSelectAndCopyManually'), {
      kind: 'error',
      key: 'tools-s2t-copy-error',
    });
  }
}

const sourceChars = computed(() => Array.from(d.text).length),
  resultChars = computed(() => Array.from(output.value).length);
const track = useToolCommands(props, () => [
  [
    's2t',
    defaultT('tools.simplified-traditional-converter.simplifiedToTraditional'),
    () => (d.dir = 's2t'),
  ],
  [
    't2s',
    defaultT('tools.simplified-traditional-converter.traditionalToSimplified'),
    () => (d.dir = 't2s'),
  ],
  [
    'highlight',
    defaultT('tools.simplified-traditional-converter.highlightDifferences'),
    () => (highlight.value = !highlight.value),
  ],
  ['swap', defaultT('common.swap'), swap, !!output.value],
  ['copy-result', defaultT('common.copyResult'), copyResult, !!output.value, 'edit'],
  [
    'clear',
    defaultT('tools.simplified-traditional-converter.clearContent'),
    clear,
    !!d.text,
    'edit',
  ],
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
    <div
      class="seg"
      role="group"
      :aria-label="defaultT('tools.simplified-traditional-converter.conversionDirection')"
    >
      <button :aria-pressed="d.dir === 's2t'" @click="d.dir = 's2t'">
        {{ defaultT('tools.simplified-traditional-converter.simplifiedChinese') }}
      </button>
      <button
        :aria-label="defaultT('tools.simplified-traditional-converter.reverseConversion')"
        :title="defaultT('tools.simplified-traditional-converter.swapInputAndOutput')"
        @click="swap"
      >
        <UiIcon name="swap" :size="18" />
      </button>
      <button :aria-pressed="d.dir === 't2s'" @click="d.dir = 't2s'">
        {{ defaultT('tools.simplified-traditional-converter.traditionalChinese') }}
      </button>
    </div>
    <small>{{
      d.dir === 's2t'
        ? defaultT('tools.simplified-traditional-converter.simplifiedToTraditional')
        : defaultT('tools.simplified-traditional-converter.traditionalToSimplified')
    }}</small>
  </div>
  <ToolSplitView sync>
    <section class="tool-card text-area-card">
      <div class="tool-card-head">
        <span>{{ defaultT('tools.simplified-traditional-converter.source') }}</span>
        <div class="bar">
          <button
            type="button"
            :disabled="!d.text"
            :aria-label="defaultT('common.clearAll')"
            :title="defaultT('common.clearAll')"
            @click="clear"
          >
            <UiIcon name="delete" :size="18" />
          </button>
        </div>
      </div>
      <textarea
        :aria-label="defaultT('tools.simplified-traditional-converter.sourceChineseText')"
        v-model="d.text"
        :placeholder="
          defaultT('tools.simplified-traditional-converter.enterChineseTextToConvertInstantly')
        "
        spellcheck="false"
      />
      <small class="hint"
        >{{ sourceChars }}
        {{ defaultT('tools.simplified-traditional-converter.characters') }}</small
      >
    </section>
    <template #right
      ><section class="tool-card text-area-card">
        <div class="tool-card-head">
          <span>{{ defaultT('tools.simplified-traditional-converter.conversionResult') }}</span>
          <div class="bar">
            <label style="font-weight: normal; font-size: var(--text-caption-size)">
              <input v-model="highlight" type="checkbox" />{{
                defaultT('tools.simplified-traditional-converter.highlightChangedCharacters')
              }}
            </label>
            <button
              type="button"
              :disabled="!output"
              :aria-label="defaultT('common.copyResult')"
              :title="defaultT('common.copyResult')"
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
          :aria-label="defaultT('tools.simplified-traditional-converter.conversionResult')"
        >
          <template v-if="output">
            <span
              v-for="(seg, i) in spans"
              :key="i"
              :class="{ changed: seg.changed && highlight }"
              >{{ seg.text }}</span
            >
          </template>
          <span v-else>{{ defaultT('tools.simplified-traditional-converter.liveResult') }}</span>
        </div>
        <small class="hint"
          >{{ resultChars }} {{ defaultT('tools.simplified-traditional-converter.characters')
          }}{{ busy ? defaultT('tools.simplified-traditional-converter.converting') : '' }}</small
        >
      </section></template
    ></ToolSplitView
  >

  <footer v-if="sourceChars > 50000" class="tool-statusbar">
    <span class="hint">{{
      defaultT('tools.simplified-traditional-converter.longTextConvertedReviewItIn')
    }}</span>
  </footer>
</template>

<style scoped>
textarea,
.result-box {
  font-family: inherit;
  flex: 1;
  min-height: 120px;
  padding: 2px 4px;
  border: 0;
  border-radius: 0;
  background: transparent;
  resize: none;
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
