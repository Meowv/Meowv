<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { convert, type HexFormat, type UrlScope } from './convert';
import { useCopy } from '../../shared/useCopy';
import { download } from '../../shared/files';
import ImportFiles from '../../components/ImportFiles.vue';
import { UiIcon } from '@/shared/icons';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ draft: Record<string, string>; active?: boolean }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const d = props.draft;
d.text ??= '';
d.mode ??= 'Base64';
d.dir ??= 'encode';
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
  return `${Array.from(value).length} 字符 · ${new TextEncoder().encode(value).length} Bytes`;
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
async function readFile([file]: File[]) {
  if (!file) return;
  if (file.size > 2 * 1024 ** 2) {
    actionError.value = '文件请控制在 2 MiB 以内';
    return;
  }
  d.text = await file.text();
}
const actionError = ref('');
const { copy, status, fallback } = useCopy();
const copiedText = computed(() => status.value);
</script>

<template>
  <div class="bar" style="justify-content: space-between">
    <div class="seg" role="group" aria-label="编码类型">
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
  </div>

  <div v-if="['Base64', 'URL', 'Hex'].includes(d.mode)" class="bar" style="min-height: 30px">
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

  <div class="conv-layout">
    <section class="tool-card text-area-card">
      <div class="tool-card-head">
        <span
          >{{ modes.find((m) => m.id === d.mode)?.label }}
          {{ d.dir === 'encode' ? '输入' : '待解码' }}</span
        >
        <div class="bar">
          <ImportFiles
            label="打开文件"
            accept=".txt,.text,text/plain"
            :primary="false"
            @files="readFile"
          />
          <button type="button" @click="loadExample">示例</button>
          <button type="button" :disabled="!d.text" aria-label="清空输入" @click="clearAll">
            清空
          </button>
        </div>
      </div>
      <textarea v-model="d.text" placeholder="输入要转换的文本…" spellcheck="false" />
      <small class="hint">{{ stats(d.text) }}</small>
    </section>

    <button
      type="button"
      class="swap-btn"
      title="将结果回填输入并反转编码/解码方向"
      aria-label="交换并反转方向"
      :disabled="!!transformation.error || !transformation.value"
      @click="swapDirection"
    >
      <UiIcon name="arrow-right" :size="18" class="swap-icon" />
    </button>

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
            @click="copy(transformation.value)"
          >
            {{ copiedText === '已复制' ? '✓ 已复制' : '复制' }}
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
      <textarea readonly :value="transformation.value" placeholder="转换结果实时显示" />
      <small class="hint">{{ stats(transformation.value) }}</small>
    </section>
  </div>

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    aria-label="手动复制内容"
    @focus="($event.target as HTMLInputElement).select()"
  />

  <footer class="tool-statusbar">
    <span v-if="transformation.error" role="alert">{{ transformation.error }}</span>
    <span v-else-if="status" role="status">{{ status }}</span>
    <span v-else class="hint">{{ d.dir === 'encode' ? '编码' : '解码' }} · 本地实时处理</span>
    <span v-if="actionError" role="alert">{{ actionError }}</span>
  </footer>
</template>

<style scoped>
.conv-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 36px minmax(0, 1fr);
  gap: 8px;
  flex: 1;
  min-height: 180px;
}
.swap-btn {
  align-self: center;
  width: 34px;
  height: 34px;
  border-radius: 50% !important;
  border: 1px solid var(--meowv-os-divider);
}
.swap-icon {
  transition: transform 0.2s;
}
textarea {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
}
textarea[readonly] {
  background: color-mix(in srgb, var(--field) 75%, transparent);
}
@container (max-width: 640px) {
  .conv-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .swap-btn {
    justify-self: center;
  }
  .swap-icon {
    transform: rotate(90deg);
  }
}
</style>
