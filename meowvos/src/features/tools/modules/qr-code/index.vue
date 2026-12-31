<script setup lang="ts">
import { defaultT } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { useToolCommands, useSelectedAction } from '../../session/commands';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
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
const { copy, copied, reset: resetCopy, fallback } = useCopy();

const levels = computed(() => [
  { value: 'L', label: defaultT('tools.qr-code.l7Recovery') },
  { value: 'M', label: defaultT('tools.qr-code.m15Recovery') },
  { value: 'Q', label: defaultT('tools.qr-code.q25Recovery') },
  { value: 'H', label: defaultT('tools.qr-code.h30Recovery') },
]);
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
    if (d.tab === 'generate') track('generate');
    svgText.value = svg;
    dismissToastKey('tools-qr-gen-error');
  } catch {
    if (id !== requestId) return;
    d.src = '';
    svgText.value = '';
    showToast(defaultT('tools.qr-code.contentExceedsTheCapacityForThis'), {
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
    resetCopy();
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
  if (file.size > 50 * 1024 ** 2) throw new Error(defaultT('tools.qr-code.imageExceeds50Mib'));
  if (
    !/\.(png|jpe?g|webp|gif)$/i.test(file.name) &&
    !/^image\/(png|jpeg|webp|gif)$/.test(file.type)
  ) {
    throw new Error(defaultT('tools.qr-code.chooseAClearPngJpegWebp'));
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 50_000_000) {
      throw new Error(defaultT('tools.qr-code.imageExceeds50MegapixelsResizeIt'));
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
    if (!result) throw new Error(defaultT('tools.qr-code.noQrCodeFoundTryA'));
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
    track('scan');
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
  ['generate', defaultT('tools.qr-code.generateQrCode'), () => (d.tab = 'generate')],
  ['scan', defaultT('tools.qr-code.readQrCode'), () => (d.tab = 'scan')],
  [
    'export',
    defaultT('tools.qr-code.export') + d.format.toUpperCase(),
    saveCurrent,
    d.tab === 'generate' && !!d.src,
    'file',
  ],
  ['copy-image', defaultT('common.copyImage'), copyImage, d.tab === 'generate' && !!d.src, 'edit'],
]);
async function copyImage() {
  const id = requestId;
  try {
    const blob = await (await fetch(d.src)).blob();
    if (id !== requestId) return;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    if (id === requestId)
      showToast(defaultT('tools.qr-code.imageCopied'), { kind: 'success', key: 'tools-qr-copy' });
  } catch {
    showToast(defaultT('tools.qr-code.cantCopyImageExportIt'), {
      kind: 'error',
      key: 'tools-qr-copy',
    });
  }
}
</script>

<template>
  <div class="bar" style="justify-content: space-between">
    <div class="seg" role="group" :aria-label="defaultT('tools.qr-code.qrMode')">
      <button type="button" :aria-pressed="d.tab === 'generate'" @click="d.tab = 'generate'">
        {{ defaultT('tools.qr-code.generateQrCode') }}
      </button>
      <button type="button" :aria-pressed="d.tab === 'scan'" @click="d.tab = 'scan'">
        {{ defaultT('tools.qr-code.readQrCode') }}
      </button>
    </div>
  </div>

  <template v-if="d.tab === 'generate'">
    <div class="qr-columns">
      <section class="tool-card text-area-card">
        <div class="tool-card-head">
          <span>{{ defaultT('tools.qr-code.qrContent') }}</span>
          <small class="hint"
            >{{ Array.from(d.text).length }} {{ defaultT('tools.qr-code.characters') }}</small
          >
        </div>
        <textarea
          :aria-label="defaultT('tools.qr-code.qrContent')"
          v-model="d.text"
          :placeholder="defaultT('tools.qr-code.enterTextALinkOrOther')"
        />
        <div class="qr-options">
          <label>
            {{ defaultT('tools.qr-code.errorCorrection') }}
            <select v-model="d.level" :aria-label="defaultT('tools.qr-code.errorCorrection')">
              <option v-for="level in levels" :key="level.value" :value="level.value">
                {{ level.label }}
              </option>
            </select>
          </label>
          <label v-if="d.format === 'png'">
            {{ defaultT('tools.qr-code.pngDimensions') }}
            <select v-model="d.size" :aria-label="defaultT('tools.qr-code.pngDimensions')">
              <option v-for="s in sizes" :key="s" :value="s">{{ s }} × {{ s }} px</option>
            </select>
          </label>
          <label>
            {{ defaultT('tools.qr-code.quietZone') }}
            <select v-model="d.margin" :aria-label="defaultT('tools.qr-code.quietZone')">
              <option value="4">{{ defaultT('tools.qr-code.standard4Modules') }}</option>
              <option value="8">{{ defaultT('tools.qr-code.wide8Modules') }}</option>
            </select>
          </label>
          <label>
            {{ defaultT('tools.qr-code.exportFormat') }}
            <select v-model="d.format" :aria-label="defaultT('tools.qr-code.exportFormat')">
              <option value="png">{{ defaultT('tools.qr-code.pngBitmap') }}</option>
              <option value="svg">{{ defaultT('tools.qr-code.svgVectorForPrint') }}</option>
            </select>
          </label>
        </div>
      </section>

      <section class="tool-card qr-preview-card">
        <div class="tool-card-head">
          <span>{{ defaultT('tools.qr-code.livePreview') }}</span>
          <div class="bar">
            <button :disabled="!d.src" @click="copyImage">
              {{ defaultT('common.copyImage') }}
            </button>
            <button class="primary" :disabled="!d.src || !svgText" @click="saveCurrent">
              {{ defaultT('common.export') }} {{ d.format.toUpperCase() }}
            </button>
          </div>
        </div>
        <div class="qr-canvas-box">
          <img
            v-if="d.src"
            :src="d.src"
            :alt="defaultT('tools.qr-code.qrCodePreview')"
            class="qr-image"
          />
          <span v-else class="qr-empty hint"
            ><UiIcon name="qrcode" :size="42" />{{
              d.text
                ? defaultT('tools.qr-code.generating')
                : defaultT('tools.qr-code.enterContentToGenerateAQr')
            }}</span
          >
        </div>
        <small v-if="d.src" class="hint"
          >{{ d.format === 'png' ? d.size + ' px' : 'SVG' }}
          {{ defaultT('tools.qr-code.correction') }} {{ d.level }}
          {{ defaultT('tools.qr-code.generatedLocallyNoUploads') }}</small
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
        :aria-label="defaultT('tools.qr-code.qrImageDropZone')"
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
            :label="defaultT('tools.qr-code.chooseQrImage')"
            accept=".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif"
            :disabled="busy"
            @files="read"
          />
          <small class="hint">{{ defaultT('tools.qr-code.dropAnImageHereOrPress') }}</small>
        </div>
        <div class="scan-preview">
          <img v-if="previewUrl" :src="previewUrl" :alt="defaultT('tools.qr-code.qrImageToScan')" />
          <span v-else class="hint">{{
            defaultT('tools.qr-code.supportsInvertedCodesAndAutomaticScaling')
          }}</span>
        </div>
        <small class="hint">{{ defaultT('tools.qr-code.upTo50Mib50Megapixels') }}</small>
      </section>

      <section class="tool-card text-area-card">
        <div class="tool-card-head">
          <span>{{ defaultT('tools.qr-code.scanResult') }}</span>
          <div class="bar">
            <button type="button" :disabled="!d.scanResult" @click="copy(d.scanResult)">
              {{ copied ? defaultT('tools.qr-code.copied') : defaultT('common.copy') }}
            </button>
            <button type="button" class="primary" :disabled="!d.scanResult" @click="useResult">
              {{ defaultT('tools.qr-code.generateQrCodeFromResult') }}
            </button>
          </div>
        </div>
        <textarea
          readonly
          :aria-label="defaultT('tools.qr-code.qrScanResult')"
          :value="d.scanResult"
          :placeholder="defaultT('tools.qr-code.decodedContentAppearsHereWithoutOverwriting')"
        />
      </section>
    </div>
  </template>

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    :aria-label="defaultT('tools.qr-code.copyResultManually')"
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
