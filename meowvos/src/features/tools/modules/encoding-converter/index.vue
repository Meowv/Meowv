<script setup lang="ts">
import ToolSplitView from '../../components/ToolSplitView.vue';
import { useToolCommands, useSelectedAction } from '../../session/commands';
import { computed, ref, watch } from 'vue';
import { convert, type HexFormat, type UrlScope } from './convert';
import { useTextImport } from '../../shared/useTextImport';
import { useCopy } from '../../shared/useCopy';
import { download } from '../../shared/files';
import ImportFiles from '../../components/ImportFiles.vue';
import { UiIcon } from '@/shared/icons';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  action?: string;
  id?: string;
  shown?: boolean;
  incoming?: File;
  draft: Record<string, string>;
  active?: boolean;
}>();
const emit = defineEmits<{ dirty: [boolean]; received: [boolean] }>();
const d = props.draft;
d.text ??= '';
d.mode ??= 'Base64';
d.dir ??= 'encode';
useSelectedAction(props, () => (d.mode === 'Base64' ? d.dir || 'encode' : ''));
d.urlSafe ??= '0';
d.urlScope ??= 'component';
d.hexFormat ??= 'spaced';

const modes = [
  { id: 'Base64', label: 'Base64' },
  { id: 'URL', label: 'URL' },
  { id: 'Unicode', label: 'Unicode' },
  { id: 'HTML', label: 'HTML 实体' },
  { id: 'Hex', label: 'Hex' },
];

const transformation = computed(() => {
  try {
    return {
      value: convert(d.text, d.mode, d.dir === 'decode', {
        urlSafe: d.urlSafe === '1',
        urlScope: (d.urlScope as UrlScope) || 'component',
        hexFormat: (d.hexFormat as HexFormat) || 'spaced',
      }),
      error: '',
    };
  } catch (error) {
    return { value: '', error: error instanceof Error ? error.message : String(error) };
  }
});

watch(
  () => [d.text, d.mode, d.dir, d.urlSafe, d.urlScope, d.hexFormat, transformation.value.value],
  () => {
    d.result = transformation.value.error ? '' : transformation.value.value;
    emit('dirty', !!d.text);
  },
  { immediate: true },
);

function stats(value: string) {
  return `${Array.from(value).length} 字符 · ${new TextEncoder().encode(value).length} 字节`;
}

function swapDirection() {
  if (transformation.value.error || !transformation.value.value) return;
  d.text = transformation.value.value;
  d.dir = d.dir === 'encode' ? 'decode' : 'encode';
}
function loadExample() {
  d.dir = 'encode';
  d.text = '你好，MeowvOS 👋';
}
function clearAll() {
  d.text = '';
  d.result = '';
}
function saveTxt() {
  if (!transformation.value.value || transformation.value.error) return;
  download(
    new Blob([transformation.value.value], { type: 'text/plain;charset=utf-8' }),
    `meowv-${d.mode.toLowerCase()}.txt`,
  );
}
const actionError = ref('');
const { copy, status, fallback, manual, reset } = useCopy();
const previous = ref<string>();
watch(
  () => d.text,
  () => {
    previous.value = undefined;
    reset();
    actionError.value = '';
  },
  { flush: 'sync' },
);
const readFile = useTextImport(
  () => d.text,
  () => props.shown,
  actionError,
  (raw) => {
    const before = d.text;
    d.text = raw;
    previous.value = before;
  },
);
watch(
  () => props.incoming,
  async (file) => {
    if (file) emit('received', await readFile([file]));
  },
  { immediate: true },
);
const options = ref(false),
  picker = ref<InstanceType<typeof ImportFiles>>();
const track = useToolCommands(props, () => [
  ['encode', '编码', () => (d.dir = 'encode')],
  ['decode', '解码', () => (d.dir = 'decode')],
  ['swap', '交换', swapDirection, !!transformation.value.value],
  ['clear', '清空内容', clearAll, !!d.text, 'edit'],
  ['open', '打开文件', () => picker.value?.open(), true, 'file'],
  ['export', '导出', saveTxt, !!d.result, 'file'],
]);
watch(
  () => props.action,
  (a) => {
    if (a) {
      d.mode = 'Base64';
      d.dir = a === 'decode' ? 'decode' : 'encode';
    }
  },
  { immediate: true },
);
watch(
  () => [d.text, d.mode, d.dir],
  () => {
    if (d.text) track(d.mode === 'Base64' ? d.dir : '');
  },
);
</script>

<template>
  <div class="bar">
    <select class="type-select" aria-label="编码类型" v-model="d.mode">
      <option v-for="m in modes" :key="m.id" :value="m.id">{{ m.label }}</option>
    </select>
    <div class="seg types" role="group" aria-label="编码类型">
      <button
        v-for="m in modes"
        :key="m.id"
        type="button"
        :aria-pressed="d.mode === m.id"
        @click="d.mode = m.id"
      >
        {{ m.label }}
      </button>
    </div>
    <div class="seg" role="group" aria-label="转换方向">
      <button type="button" :aria-pressed="d.dir === 'encode'" @click="d.dir = 'encode'">
        编码
      </button>
      <button type="button" :aria-pressed="d.dir === 'decode'" @click="d.dir = 'decode'">
        解码
      </button>
    </div>
    <button
      type="button"
      class="swap-btn"
      title="交换输入与结果"
      aria-label="交换并反转方向"
      :disabled="!!transformation.error || !transformation.value"
      @click="swapDirection"
    >
      <UiIcon name="swap" :size="18" class="swap-icon" />
    </button>

    <button
      v-if="['Base64', 'URL', 'Hex'].includes(d.mode)"
      :aria-expanded="options"
      @click="options = !options"
    >
      <UiIcon name="adjustments" :size="18" />配置
    </button>
  </div>
  <div
    v-if="options && ['Base64', 'URL', 'Hex'].includes(d.mode)"
    class="bar"
    style="min-height: 30px"
  >
    <label v-if="d.mode === 'Base64'">
      <input
        type="checkbox"
        :checked="d.urlSafe === '1'"
        @change="d.urlSafe = ($event.target as HTMLInputElement).checked ? '1' : '0'"
      />
      URL Safe（-_ 替换 +/、省略尾部 =）
    </label>
    <label v-if="d.mode === 'URL'">
      范围
      <select v-model="d.urlScope" aria-label="URL 编码范围">
        <option value="component">URL 组件（encodeURIComponent）</option>
        <option value="full">完整 URL（encodeURI，保留 ://）</option>
      </select>
    </label>
    <label v-if="d.mode === 'Hex'">
      格式
      <select v-model="d.hexFormat" aria-label="Hex 输出格式">
        <option value="spaced">48 65（空格分隔）</option>
        <option value="compact">4865（连续）</option>
        <option value="prefixed">0x48 0x65</option>
        <option value="escaped">\x48\x65</option>
      </select>
    </label>
    <span class="hint">实时转换，无需手动执行</span>
  </div>

  <ToolSplitView sync>
    <section class="tool-card text-area-card">
      <div class="tool-card-head">
        <span
          >{{ modes.find((m) => m.id === d.mode)?.label }}
          {{ d.dir === 'encode' ? '输入' : '待解码' }}</span
        >
        <div class="bar">
          <ImportFiles
            ref="picker"
            label="打开文件"
            accept=".txt,.text,text/plain"
            :primary="false"
            @files="readFile"
          />
          <button
            v-if="previous !== undefined"
            @click="
              d.text = previous!;
              previous = undefined;
            "
          >
            撤销导入</button
          ><button type="button" @click="loadExample">示例</button>
          <button type="button" :disabled="!d.text" aria-label="清空输入" @click="clearAll">
            <UiIcon name="delete" :size="18" />
          </button>
        </div>
      </div>
      <textarea
        aria-label="转换输入"
        v-model="d.text"
        placeholder="输入要转换的文本…"
        spellcheck="false"
      />
      <small class="hint">{{ stats(d.text) }}</small>
    </section>

    <template #right>
      <section class="tool-card text-area-card">
        <div class="tool-card-head">
          <span
            >{{ modes.find((m) => m.id === d.mode)?.label }}
            {{ d.dir === 'encode' ? '编码结果' : '解码结果' }}</span
          >
          <div class="bar">
            <button
              type="button"
              :disabled="!transformation.value || !!transformation.error"
              aria-label="复制结果"
              title="复制结果"
              @click="copy(transformation.value)"
            >
              <UiIcon name="copy" :size="18" />
            </button>
            <button
              type="button"
              :disabled="!transformation.value || !!transformation.error"
              @click="saveTxt"
            >
              保存
            </button>
          </div>
        </div>
        <textarea
          aria-label="转换结果"
          readonly
          :value="transformation.value"
          placeholder="转换结果实时显示"
        />
        <small class="hint">{{ stats(transformation.value) }}</small>
      </section></template
    ></ToolSplitView
  >

  <input
    v-if="fallback"
    ref="manual"
    readonly
    :value="fallback"
    aria-label="手动复制内容"
    @focus="($event.target as HTMLInputElement).select()"
  />

  <footer v-if="transformation.error || status || actionError" class="tool-statusbar">
    <span v-if="transformation.error" role="alert">{{ transformation.error }}</span>
    <span v-else-if="status" role="status">{{ status }}</span>
    <span v-if="actionError" role="alert">{{ actionError }}</span>
  </footer>
</template>

<style scoped>
.type-select {
  display: none;
}
@container (max-width:650px) {
  .types.seg {
    display: none;
  }
  .type-select {
    display: block;
  }
}

textarea {
  font-family: ui-monospace, Menlo, monospace;
}
</style>
