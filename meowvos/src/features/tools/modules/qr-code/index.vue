<script setup lang="ts">
import { defaultT } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';
import { useToolCommands, useSelectedAction } from '../../session/commands';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { canvas, download } from '../../shared/files';
import MeowvOSSelect from '@/shared/ui/MeowvOSSelect.vue';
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
  scanError = ref(''),
  previewUrl = ref(''),
  dragging = ref(false),
  busy = ref(false),
  imageCopied = ref(false);
const picker = ref<HTMLInputElement>();
const { copy, copied, reset: resetCopy, fallback } = useCopy();

const levels = computed(() => [
  { value: 'L', label: defaultT('tools.qr-code.l7Recovery') },
  { value: 'M', label: defaultT('tools.qr-code.m15Recovery') },
  { value: 'Q', label: defaultT('tools.qr-code.q25Recovery') },
  { value: 'H', label: defaultT('tools.qr-code.h30Recovery') },
]);
const marginOptions = computed(() => [
  { value: '4', label: defaultT('tools.qr-code.standard4Modules') },
  { value: '8', label: defaultT('tools.qr-code.wide8Modules') },
]);
const sizeOptions = computed(() =>
  ['256', '512', '1024'].map((s) => ({ value: s, label: `${s} × ${s} px` })),
);
const formatOptions = computed(() => [
  { value: 'png', label: defaultT('tools.qr-code.pngBitmap') },
  { value: 'svg', label: defaultT('tools.qr-code.svgVectorForPrint') },
]);
const scanUrl = computed(() => {
  const value = d.scanResult.trim();
  return isAllowedLinkUrl(value) ? value : '';
});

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
  timer: ReturnType<typeof setTimeout> | undefined,
  imageCopyTimer: ReturnType<typeof setTimeout> | undefined;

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
    imageCopied.value = false;
    clearTimeout(imageCopyTimer);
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
  scanError.value = '';
  try {
    const data = await decodeFile(file);
    d.scanResult = data;
    setPreview(file);
    dismissToastKey('tools-qr-scan-error');
    emit('dirty', true);
    track('scan');
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    scanError.value = message;
    showToast(message, {
      kind: 'error',
      key: 'tools-qr-scan-error',
    });
  } finally {
    scanning.value = false;
    busy.value = false;
  }
}

function openResultLink() {
  if (scanUrl.value) window.open(scanUrl.value, '_blank', 'noopener,noreferrer');
}

function openPicker() {
  if (!busy.value) picker.value?.click();
}
function onPickFiles(e: Event) {
  const input = e.target as HTMLInputElement;
  void read(Array.from(input.files ?? []));
  input.value = '';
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
  clearTimeout(imageCopyTimer);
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
    if (id === requestId) {
      imageCopied.value = true;
      clearTimeout(imageCopyTimer);
      imageCopyTimer = setTimeout(() => (imageCopied.value = false), 2000);
      showToast(defaultT('tools.qr-code.imageCopied'), { kind: 'success', key: 'tools-qr-copy' });
    }
  } catch {
    showToast(defaultT('tools.qr-code.cantCopyImageExportIt'), {
      kind: 'error',
      key: 'tools-qr-copy',
    });
  }
}
</script>

<template>
  <div class="bar qr-mode-bar">
    <div class="seg qr-mode-seg" role="group" :aria-label="defaultT('tools.qr-code.qrMode')">
      <button type="button" :aria-pressed="d.tab === 'generate'" @click="d.tab = 'generate'">
        <UiIcon name="qrcode" :size="15" />{{ defaultT('tools.qr-code.generateQrCode') }}
      </button>
      <button type="button" :aria-pressed="d.tab === 'scan'" @click="d.tab = 'scan'">
        <UiIcon name="search" :size="15" />{{ defaultT('tools.qr-code.readQrCode') }}
      </button>
    </div>
  </div>

  <template v-if="d.tab === 'generate'">
    <div class="qr-columns">
      <section class="tool-card text-area-card qr-input-card">
        <div class="tool-card-head">
          <span>{{ defaultT('tools.qr-code.qrContent') }}</span>
          <div class="bar">
            <small class="hint"
              >{{ Array.from(d.text).length }} {{ defaultT('tools.qr-code.characters') }}</small
            >
            <button v-if="d.text" type="button" class="qr-clear-btn" @click="d.text = ''">
              {{ defaultT('common.clear') }}
            </button>
          </div>
        </div>
        <textarea
          :aria-label="defaultT('tools.qr-code.qrContent')"
          v-model="d.text"
          :placeholder="defaultT('tools.qr-code.enterTextALinkOrOther')"
        />
        <div class="qr-options">
          <div class="qr-opt">
            <span>{{ defaultT('tools.qr-code.errorCorrection') }}</span>
            <MeowvOSSelect
              :label="defaultT('tools.qr-code.errorCorrection')"
              :value="d.level"
              :options="levels"
              @change="(value) => (d.level = value)"
            />
          </div>
          <div class="qr-opt">
            <span>{{ defaultT('tools.qr-code.quietZone') }}</span>
            <MeowvOSSelect
              :label="defaultT('tools.qr-code.quietZone')"
              :value="d.margin"
              :options="marginOptions"
              @change="(value) => (d.margin = value)"
            />
          </div>
          <div class="qr-opt">
            <span>{{ defaultT('tools.qr-code.exportSize') }}</span>
            <MeowvOSSelect
              :label="defaultT('tools.qr-code.exportSize')"
              :value="d.size"
              :options="sizeOptions"
              @change="(value) => (d.size = value)"
            />
          </div>
          <div class="qr-opt">
            <span>{{ defaultT('tools.qr-code.exportFormat') }}</span>
            <MeowvOSSelect
              :label="defaultT('tools.qr-code.exportFormat')"
              :value="d.format"
              :options="formatOptions"
              @change="(value) => (d.format = value)"
            />
          </div>
        </div>
      </section>

      <section class="tool-card qr-preview-card">
        <div class="tool-card-head">
          <span>{{ defaultT('tools.qr-code.livePreview') }}</span>
          <div class="bar qr-preview-actions">
            <button type="button" class="qr-action-btn" :disabled="!d.src" @click="copyImage">
              <UiIcon :name="imageCopied ? 'confirm' : 'copy'" :size="15" />{{
                imageCopied ? defaultT('common.copied') : defaultT('common.copy')
              }}
            </button>
            <button
              type="button"
              class="qr-action-btn qr-export-btn"
              :disabled="!d.src || !svgText"
              :title="defaultT('common.export') + ' ' + d.format.toUpperCase()"
              @click="saveCurrent"
            >
              <UiIcon name="download" :size="15" />{{ defaultT('common.export') }}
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
        @keydown.enter.self.prevent="openPicker"
      >
        <div class="tool-card-head">
          <span>{{ defaultT('tools.qr-code.qrImage') }}</span>
          <div class="bar">
            <small v-if="scanning" class="hint">{{ defaultT('tools.qr-code.scanning') }}</small>
            <button v-if="previewUrl" type="button" :disabled="busy" @click="openPicker">
              {{ defaultT('tools.qr-code.replaceImage') }}
            </button>
          </div>
        </div>
        <div v-if="previewUrl" class="scan-preview has-image">
          <img :src="previewUrl" :alt="defaultT('tools.qr-code.qrImageToScan')" />
        </div>
        <div v-else class="scan-preview scan-empty" @click="openPicker">
          <span class="scan-empty-icon"><UiIcon name="qrcode" :size="32" /></span>
          <strong>{{ defaultT('tools.qr-code.dropQrImageHere') }}</strong>
          <small>{{ defaultT('tools.qr-code.clickOrPasteQr') }}</small>
          <small class="scan-empty-sub">{{
            defaultT('tools.qr-code.supportsInvertedCodesAndAutomaticScaling')
          }}</small>
        </div>
      </section>

      <section class="tool-card text-area-card qr-result-card">
        <div class="tool-card-head">
          <span>{{ defaultT('tools.qr-code.scanResult') }}</span>
          <div class="bar">
            <button v-if="scanUrl" type="button" class="qr-action-btn" @click="openResultLink">
              <UiIcon name="open-external" :size="15" />{{ defaultT('tools.qr-code.openLink') }}
            </button>
            <button
              type="button"
              class="qr-action-btn"
              :disabled="!d.scanResult"
              @click="copy(d.scanResult)"
            >
              <UiIcon :name="copied ? 'confirm' : 'copy'" :size="15" />{{
                copied ? defaultT('common.copied') : defaultT('common.copy')
              }}
            </button>
          </div>
        </div>
        <div v-if="scanError" class="qr-scan-error" role="alert">
          <UiIcon name="warning" :size="15" />
          <span>{{ scanError }}</span>
        </div>
        <textarea
          readonly
          :aria-label="defaultT('tools.qr-code.qrScanResult')"
          :value="d.scanResult"
          :placeholder="defaultT('tools.qr-code.decodedContentAppearsHere')"
        />
      </section>
    </div>
  </template>

  <input
    ref="picker"
    type="file"
    class="qr-file-input"
    accept=".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif"
    @change="onPickFiles"
  />

  <input
    v-if="fallback"
    readonly
    :value="fallback"
    :aria-label="defaultT('tools.qr-code.copyResultManually')"
    @focus="($event.target as HTMLInputElement).select()"
  />
</template>

<style scoped>
.qr-mode-bar {
  justify-content: center;
}
.seg.qr-mode-seg {
  padding: 3px;
  border: 1px solid var(--meowv-os-divider);
  background: color-mix(in srgb, var(--field) 70%, var(--text) 8%);
}
.seg.qr-mode-seg button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 14px;
}
.seg.qr-mode-seg button[aria-pressed='true'] {
  background: var(--field) !important;
  color: var(--accent) !important;
  box-shadow: 0 1px 4px #0002;
}
.qr-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  flex: 1;
  min-height: 360px;
}
@container (max-width: 620px) {
  .qr-columns {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: minmax(340px, auto);
    flex: none;
  }
}
.qr-input-card.text-area-card textarea,
.qr-result-card.text-area-card textarea {
  padding: 4px 0;
  line-height: 1.6;
}
.qr-clear-btn {
  font-size: var(--text-caption-size);
  padding: 2px 8px;
}
.qr-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 12px 20px;
  padding-top: 6px;
}
.qr-opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  font-size: var(--text-label-size);
  color: var(--text);
}
.qr-opt > span {
  flex: none;
  white-space: nowrap;
}
.qr-opt .meowv-os-select {
  max-width: 100%;
  flex: none;
}
.qr-preview-card {
  align-items: stretch;
}
.qr-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.qr-canvas-box {
  display: grid;
  place-items: center;
  flex: 1;
  min-height: 220px;
  padding: 8px;
}
.qr-empty {
  display: grid;
  justify-items: center;
  gap: 10px;
}
.qr-image {
  background: #fff;
  width: min(100%, 320px);
  aspect-ratio: 1;
  border-radius: var(--radius-card);
  box-shadow: 0 2px 12px #0000001f;
  image-rendering: pixelated;
}
.drop-zone.dragging {
  border-color: var(--accent);
}
.scan-preview {
  display: grid;
  place-items: center;
  flex: 1;
  min-height: 160px;
  border-radius: var(--radius-control);
  overflow: hidden;
}
.scan-preview.has-image {
  background: repeating-conic-gradient(#8882 0 25%, transparent 0 50%) 0/16px 16px;
}
.scan-preview img {
  max-width: 100%;
  max-height: 300px;
  object-fit: contain;
}
.scan-empty {
  align-content: center;
  justify-items: center;
  gap: 7px;
  padding: 20px 16px;
  border: 1.5px dashed color-mix(in srgb, var(--text-secondary) 45%, transparent);
  background: transparent;
  cursor: pointer;
  text-align: center;
  transition: border-color 0.15s ease;
}
.scan-empty:hover {
  border-color: var(--accent);
}
.qr-file-input {
  display: none;
}
.scan-empty-icon {
  display: inline-grid;
  place-items: center;
  width: 56px;
  height: 56px;
  margin-bottom: 2px;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent);
}
.scan-empty strong {
  font-size: var(--text-body-size);
}
.scan-empty small {
  color: var(--text-secondary);
  line-height: 1.5;
}
.scan-empty .scan-empty-sub {
  opacity: 0.85;
}
.qr-scan-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--meowv-os-danger) 30%, var(--meowv-os-divider));
  border-radius: var(--radius-control);
  background: color-mix(in srgb, var(--meowv-os-danger) 8%, transparent);
  color: var(--meowv-os-danger);
  font-size: var(--text-caption-size);
  line-height: 1.45;
}
.qr-scan-error svg {
  flex: none;
  margin-top: 1px;
}
</style>
