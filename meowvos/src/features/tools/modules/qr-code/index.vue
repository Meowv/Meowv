<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { useToolCommands, useSelectedAction } from '../../session/commands';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { canvas, download } from '../../shared/files';
import ImportFiles from '../../components/ImportFiles.vue';
import { useCopy } from '../../shared/useCopy';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  id?: string;
  shown?: boolean;
  draft: Record<string, string>;
  action?: string;
  active?: boolean;
  incoming?: File;
}>();
const emit = defineEmits<{ dirty: [boolean]; received: [boolean] }>();
const d = props.draft;
d.tab ??= 'generate';
useSelectedAction(props, () => d.tab || 'generate');
d.text ??= '';
d.level ??= 'M';
d.size ??= '512';
d.margin ??= '4';
d.format ??= 'png';
d.scanResult ??= '';

const svgText = ref(''),
  scanning = ref(false),
  previewUrl = ref(''),
  dragging = ref(false),
  busy = ref(false);
const { copy, status: copyStatus, fallback } = useCopy();

const levels = [
  { value: 'L', label: 'L · 约 7% 容错' },
  { value: 'M', label: 'M · 约 15% 容错' },
  { value: 'Q', label: 'Q · 约 25% 容错' },
  { value: 'H', label: 'H · 约 30% 容错' },
];
const sizes = ['256', '512', '1024'];

watch(
  () => props.action,
  (action) => {
    if (!action) return;
    if (action === 'scan') d.tab = 'scan';
    else if (action === 'generate') d.tab = 'generate';
  },
  { immediate: true },
);

let requestId = 0,
  timer: ReturnType<typeof setTimeout> | undefined;

async function regenerate() {
  const id = ++requestId;
  const text = d.text;
  if (!text) {
    d.src = '';
    svgText.value = '';
    dismissToastKey('tools-qr-gen-error');
    return;
  }
  try {
    const qrcode = await import('qrcode');
    const options = {
      errorCorrectionLevel: d.level,
      width: Number(d.size) || 512,
      margin: Math.max(4, Number(d.margin) || 4),
    };
    const [png, svg] = await Promise.all([
      qrcode.toDataURL(text, options),
      qrcode.toString(text, { ...options, type: 'svg' }),
    ]);
    if (id !== requestId) return;
    d.src = png;
    if (d.tab === 'generate') track('生成二维码');
    svgText.value = svg;
    dismissToastKey('tools-qr-gen-error');
  } catch {
    if (id !== requestId) return;
    d.src = '';
    svgText.value = '';
    showToast('内容超出当前纠错级别容量，请缩短文本或降低纠错级别', {
      kind: 'error',
      key: 'tools-qr-gen-error',
    });
  }
}

watch(
  () => [d.text, d.level, d.size, d.margin],
  () => {
    requestId++;
    d.src = '';
    svgText.value = '';
    dismissToastKey('tools-qr-gen-error');
    copyStatus.value = '';
    clearTimeout(timer);
    timer = setTimeout(() => void regenerate(), 150);
    emit('dirty', !!d.text || !!d.scanResult);
  },
  { immediate: true, flush: 'sync' },
);

function downloadPng() {
  if (!d.src) return;
  const a = document.createElement('a');
  a.href = d.src;
  a.download = `qrcode-${d.size || '512'}.png`;
  a.click();
}
function downloadSvg() {
  if (!svgText.value) return;
  download(
    new Blob([svgText.value], { type: 'image/svg+xml;charset=utf-8' }),
    `qrcode-${d.level}.svg`,
  );
}
function saveCurrent() {
  if (!d.src || !svgText.value) return;
  if (d.format === 'svg') downloadSvg();
  else downloadPng();
}

function setPreview(file: File) {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  previewUrl.value = URL.createObjectURL(file);
}

async function decodeFile(file: File) {
  if (file.size > 50 * 1024 ** 2) throw new Error('图片大小超过 50 MiB 上限');
  if (
    !/\.(png|jpe?g|webp|gif)$/i.test(file.name) &&
    !/^image\/(png|jpeg|webp|gif)$/.test(file.type)
  ) {
    throw new Error('请使用清晰的 PNG、JPEG、WebP 或 GIF 图片');
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 50_000_000) {
      throw new Error('图片像素超过 5000 万上限，请缩小后再试');
    }
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale)),
      h = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas(w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const jsQR = (await import('jsqr')).default;
    const result = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, {
      inversionAttempts: 'attemptBoth',
    });
    if (!result) throw new Error('未识别到二维码，请换用更清晰或正面对准的截图');
    return result.data;
  } finally {
    bitmap.close();
  }
}

async function read(files: File[]) {
  const file = files[0];
  if (!file || scanning.value) return;
  scanning.value = true;
  busy.value = true;
  try {
    const data = await decodeFile(file);
    d.scanResult = data;
    setPreview(file);
    dismissToastKey('tools-qr-scan-error');
    emit('dirty', true);
    track('二维码识别');
    return true;
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), {
      kind: 'error',
      key: 'tools-qr-scan-error',
    });
  } finally {
    scanning.value = false;
    busy.value = false;
  }
}

function useResult() {
  if (!d.scanResult) return;
  d.text = d.scanResult;
  d.tab = 'generate';
}

function onPaste(e: ClipboardEvent) {
  const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
  if (files.length && d.tab === 'scan') {
    e.preventDefault();
    void read(files);
  }
}
function globalPaste(e: ClipboardEvent) {
  if (!props.active || d.tab !== 'scan') return;
  const target = e.target as HTMLElement | null;
  if (target?.closest('input, textarea, [contenteditable="true"]')) return;
  onPaste(e);
}
watch(
  () => props.incoming,
  async (file) => {
    if (!file) return;
    d.tab = 'scan';
    emit('received', !!(await read([file])));
  },
  { immediate: true },
);
onMounted(() => window.addEventListener('paste', globalPaste));
onBeforeUnmount(() => {
  clearTimeout(timer);
  requestId++;
  dismissToastKey('tools-qr-gen-error');
  dismissToastKey('tools-qr-scan-error');
  window.removeEventListener('paste', globalPaste);
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
});
const track = useToolCommands(props, () => [
  ['generate', '生成二维码', () => (d.tab = 'generate')],
  ['scan', '识别二维码', () => (d.tab = 'scan')],
  [
    'export',
    '导出 ' + d.format.toUpperCase(),
    saveCurrent,
    d.tab === 'generate' && !!d.src,
    'file',
  ],
  ['copy-image', '复制图片', copyImage, d.tab === 'generate' && !!d.src, 'edit'],
]);
async function copyImage() {
  const id = requestId;
  try {
    const blob = await (await fetch(d.src)).blob();
    if (id !== requestId) return;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    if (id === requestId) showToast('已复制图片', { kind: 'success', key: 'tools-qr-copy' });
  } catch {
    showToast('无法复制图片，请导出后使用', { kind: 'error', key: 'tools-qr-copy' });
  }
}
</script>

<template>
  <div class="bar" style="justify-content: space-between">
    <div class="seg" role="group" aria-label="二维码模式">
      <button type="button" :aria-pressed="d.tab === 'generate'" @click="d.tab = 'generate'">
        生成二维码
      </button>
      <button type="button" :aria-pressed="d.tab === 'scan'" @click="d.tab = 'scan'">
        识别二维码
      </button>
    </div>
  </div>

  <template v-if="d.tab === 'generate'">
    <div class="qr-columns">
      <section class="tool-card text-area-card">
        <div class="tool-card-head">
          <span>二维码内容</span>
          <small class="hint">{{ Array.from(d.text).length }} 字</small>
        </div>
        <textarea
          aria-label="二维码内容"
          v-model="d.text"
          placeholder="输入文本、链接或任意内容，自动实时生成…"
        />
        <div class="qr-options">
          <label>
            纠错级别
            <select v-model="d.level" aria-label="纠错级别">
              <option v-for="level in levels" :key="level.value" :value="level.value">
                {{ level.label }}
              </option>
            </select>
          </label>
          <label v-if="d.format === 'png'">
            PNG 尺寸
            <select v-model="d.size" aria-label="PNG 尺寸">
              <option v-for="s in sizes" :key="s" :value="s">{{ s }} × {{ s }} px</option>
            </select>
          </label>
          <label>
            静区边距
            <select v-model="d.margin" aria-label="静区边距">
              <option value="4">标准（4 模块）</option>
              <option value="8">宽（8 模块）</option>
            </select>
          </label>
          <label>
            导出格式
            <select v-model="d.format" aria-label="导出格式">
              <option value="png">PNG 位图</option>
              <option value="svg">SVG 矢量（适合印刷）</option>
            </select>
          </label>
        </div>
      </section>

      <section class="tool-card qr-preview-card">
        <div class="tool-card-head">
          <span>实时预览</span>
          <div class="bar">
            <button :disabled="!d.src" @click="copyImage">复制图片</button>
            <button class="primary" :disabled="!d.src || !svgText" @click="saveCurrent">
              导出 {{ d.format.toUpperCase() }}
            </button>
          </div>
        </div>
        <div class="qr-canvas-box">
          <img v-if="d.src" :src="d.src" :alt="'二维码预览'" class="qr-image" />
          <span v-else class="qr-empty hint"
            ><UiIcon name="qrcode" :size="42" />{{
              d.text ? '正在生成…' : '输入内容后自动生成二维码'
            }}</span
          >
        </div>
        <small v-if="d.src" class="hint"
          >{{ d.format === 'png' ? d.size + ' px' : 'SVG' }} · 纠错 {{ d.level }} ·
          本地生成，不上传内容</small
        >
      </section>
    </div>
  </template>

  <template v-else>
    <div class="qr-columns">
      <section
        class="tool-card drop-zone"
        :class="{ dragging }"
        tabindex="0"
        aria-label="二维码图片投放区"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="
          dragging = false;
          read(Array.from($event.dataTransfer?.files ?? []));
        "
        @paste="onPaste"
      >
        <div class="drop-zone-head">
          <ImportFiles
            label="选择二维码图片"
            accept=".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif"
            :disabled="busy"
            @files="read"
          />
          <small class="hint">或拖拽图片到此，也可直接按 ⌘/Ctrl + V 粘贴截图</small>
        </div>
        <div class="scan-preview">
          <img v-if="previewUrl" :src="previewUrl" alt="待识别的二维码图片" />
          <span v-else class="hint">支持反色二维码（黑底白码）与超大图自动缩放</span>
        </div>
        <small class="hint">单张限 50 MiB / 5000 万像素 · 仅在本机解码</small>
      </section>

      <section class="tool-card text-area-card">
        <div class="tool-card-head">
          <span>识别结果</span>
          <div class="bar">
            <button type="button" :disabled="!d.scanResult" @click="copy(d.scanResult)">
              {{ copyStatus === '已复制' ? '✓ 已复制' : '复制' }}
            </button>
            <button type="button" class="primary" :disabled="!d.scanResult" @click="useResult">
              以此生成二维码
            </button>
          </div>
        </div>
        <textarea
          readonly
          aria-label="二维码识别结果"
          :value="d.scanResult"
          placeholder="识别到的内容显示在这里，不会覆盖其他草稿"
        />
      </section>
    </div>
  </template>

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    aria-label="手动复制识别结果"
    @focus="($event.target as HTMLInputElement).select()"
  />
</template>

<style scoped>
.qr-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  flex: 1;
  min-height: 360px;
}
@container (max-width:620px) {
  .qr-columns {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: minmax(340px, auto);
    flex: none;
  }
}
.qr-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.qr-options label {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  font-size: var(--text-caption-size);
  color: var(--text-secondary);
}
.qr-preview-card {
  align-items: stretch;
}
.qr-canvas-box {
  display: grid;
  place-items: center;
  flex: 1;
  min-height: 200px;
  padding: 14px;
  border-radius: var(--radius-control);
  background: var(--field);
  border: 1px solid var(--meowv-os-divider);
}
.qr-empty {
  display: grid;
  justify-items: center;
  gap: 10px;
}
.qr-image {
  background: white;
  width: min(100%, 300px);
  aspect-ratio: 1;
  image-rendering: pixelated;
}
.drop-zone {
  justify-content: space-between;
}
.drop-zone.dragging {
  border-color: var(--accent);
  background: var(--meowv-os-selected);
}
.drop-zone-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.scan-preview {
  display: grid;
  place-items: center;
  flex: 1;
  min-height: 140px;
  border-radius: var(--radius-control);
  background: repeating-conic-gradient(#8882 0 25%, transparent 0 50%) 0/16px 16px;
  overflow: hidden;
}
.scan-preview img {
  max-height: 260px;
}
</style>
