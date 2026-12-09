<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { defaultT, type Translate } from '@/i18n';
import { usePopupHeaderGlow } from '@/shared/composables/usePopupHeaderGlow';
import { canDisplayWallpaper } from './wallpaper';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import {
  listWallpaperFiles,
  readWallpaperFolder,
  saveWallpaperFolder,
  type WallpaperDirectory,
  type WallpaperFile,
} from './localWallpaperFolder';

const props = defineProps<{ storageKey: string | null; disabled: boolean; t?: Translate }>();
const emit = defineEmits<{ select: [file: File] }>();
const t: Translate = (key, params) => (props.t ?? defaultT)(key, params);
const PAGE_SIZE = 30;
const input = ref<HTMLInputElement | null>(null);
const folderName = ref('');
const entries = shallowRef<WallpaperFile[]>([]);
const folder = shallowRef<WallpaperDirectory | null>(null);
const needsPermission = ref(false);
const scanning = ref(false);
const loading = ref(false);
const page = ref(0);
const totalPages = computed(() => Math.max(1, Math.ceil(entries.value.length / PAGE_SIZE)));
const images = shallowRef<Array<{ entry: WallpaperFile; url: string }>>([]);
const preview = shallowRef<{ file: File; url: string } | null>(null);
const dialog = ref<HTMLDialogElement | null>(null);
const previewHeader = ref<HTMLElement | null>(null);
const { glowRef, moveGlow, clearGlow } = usePopupHeaderGlow(previewHeader);
let scanController = new AbortController();
let previewController = new AbortController();
let pageRequest = 0;

function clearImages(): void {
  for (const image of images.value) URL.revokeObjectURL(image.url);
  images.value = [];
}

function closePreview(): void {
  clearGlow();
  previewController.abort();
  dialog.value?.close();
  if (preview.value) URL.revokeObjectURL(preview.value.url);
  preview.value = null;
}

function startScan(): AbortSignal {
  scanController.abort();
  scanController = new AbortController();
  scanning.value = true;
  dismissToastKey('folder-error');
  closePreview();
  return scanController.signal;
}

async function scan(directory: WallpaperDirectory, signal: AbortSignal): Promise<void> {
  const files = await listWallpaperFiles(directory, signal);
  if (signal.aborted) return;
  folder.value = directory;
  folderName.value = directory.name;
  needsPermission.value = false;
  page.value = 0;
  entries.value = files;
}

watch(
  () => props.storageKey,
  async (key) => {
    const signal = startScan();
    folder.value = null;
    folderName.value = '';
    entries.value = [];
    needsPermission.value = false;
    dismissToastKey('folder-storage');
    try {
      const saved = key ? await readWallpaperFolder(key) : null;
      if (signal.aborted || !saved) return;
      folder.value = saved;
      folderName.value = saved.name;
      // 浏览器重启后，权限请求必须跟随一次显式点击。
      if ((await saved.queryPermission({ mode: 'read' })) === 'granted') await scan(saved, signal);
      else if (!signal.aborted) needsPermission.value = true;
    } catch {
      if (!signal.aborted) showToast(t('settings.wallpaper.folder.sessionOnly'), { kind: 'warning', key: 'folder-storage' });
    } finally {
      if (!signal.aborted) scanning.value = false;
    }
  },
  { immediate: true },
);

async function chooseFolder(): Promise<void> {
  const picker = (
    window as Window & {
      showDirectoryPicker?: (options: { mode: 'read' }) => Promise<WallpaperDirectory>;
    }
  ).showDirectoryPicker;
  if (!picker) {
    input.value?.click();
    return;
  }
  const signal = startScan();
  const key = props.storageKey;
  try {
    const selected = await picker.call(window, { mode: 'read' });
    if (signal.aborted) return;
    await scan(selected, signal);
    if (key && !signal.aborted) {
      try {
        await saveWallpaperFolder(key, selected);
        if (!signal.aborted) dismissToastKey('folder-storage');
      } catch {
        if (!signal.aborted) showToast(t('settings.wallpaper.folder.sessionOnly'), { kind: 'warning', key: 'folder-storage' });
      }
    }
  } catch (cause) {
    if (!signal.aborted && !(cause instanceof DOMException && cause.name === 'AbortError')) {
      showToast(t('settings.wallpaper.folder.readFailed'), { kind: 'error', key: 'folder-error' });
    }
  } finally {
    if (!signal.aborted) scanning.value = false;
  }
}

async function reconnect(): Promise<void> {
  const selected = folder.value;
  if (!selected) return;
  const signal = startScan();
  try {
    const permission = await selected.requestPermission({ mode: 'read' });
    if (signal.aborted) return;
    if (permission === 'granted') await scan(selected, signal);
    else showToast(t('settings.wallpaper.folder.permissionDenied'), { kind: 'error', key: 'folder-error' });
  } catch {
    if (!signal.aborted) showToast(t('settings.wallpaper.folder.readFailed'), { kind: 'error', key: 'folder-error' });
  } finally {
    if (!signal.aborted) scanning.value = false;
  }
}

function chooseFallback(event: Event): void {
  const target = event.target as HTMLInputElement;
  const files = Array.from(target.files ?? []);
  target.value = '';
  if (!files.length) return;
  startScan();
  folder.value = null;
  needsPermission.value = false;
  folderName.value = files[0]!.webkitRelativePath.split('/')[0] ?? '';
  entries.value = files
    .filter(
      (file) =>
        file.webkitRelativePath.split('/').length <= 2 &&
        /\.(jpe?g|png|webp|gif|bmp|svg|avif)$/i.test(file.name),
    )
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }))
    .map((file) => ({ name: file.name, getFile: async () => file }));
  page.value = 0;
  showToast(t('settings.wallpaper.folder.sessionOnly'), { kind: 'warning', key: 'folder-storage' });
  scanning.value = false;
}

watch([entries, page], async () => {
  const request = ++pageRequest;
  clearImages();
  closePreview();
  loading.value = true;
  let failed = false;
  const next: typeof images.value = [];
  for (const entry of entries.value.slice(page.value * PAGE_SIZE, (page.value + 1) * PAGE_SIZE)) {
    try {
      const file = await entry.getFile();
      if (request !== pageRequest) break;
      next.push({ entry, url: URL.createObjectURL(file) });
    } catch {
      failed = true;
    }
  }
  if (request !== pageRequest) {
    for (const image of next) URL.revokeObjectURL(image.url);
    return;
  }
  images.value = next;
  loading.value = false;
  if (failed) showToast(t('settings.wallpaper.folder.readFailed'), { kind: 'error', key: 'folder-error' });
});

async function openPreview(entry: WallpaperFile): Promise<void> {
  closePreview();
  previewController = new AbortController();
  const signal = previewController.signal;
  dismissToastKey('folder-error');
  let url = '';
  try {
    const file = await entry.getFile();
    if (signal.aborted) return;
    url = URL.createObjectURL(file);
    if (!(await canDisplayWallpaper(url, signal))) {
      if (!signal.aborted) showToast(t('settings.wallpaper.loadFailed'), { kind: 'error', key: 'folder-error' });
      URL.revokeObjectURL(url);
      return;
    }
    preview.value = { file, url };
    await nextTick();
    if (!signal.aborted) dialog.value?.showModal();
  } catch {
    if (url) URL.revokeObjectURL(url);
    if (!signal.aborted) showToast(t('settings.wallpaper.folder.readFailed'), { kind: 'error', key: 'folder-error' });
  }
}

function selectPreview(): void {
  if (preview.value && !props.disabled) emit('select', preview.value.file);
  closePreview();
}

onBeforeUnmount(() => {
  scanController.abort();
  pageRequest++;
  clearImages();
  closePreview();
});
</script>

<template>
  <div class="space-y-2" data-wallpaper-folder>
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="text-[12px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
        {{ t('settings.wallpaper.folder.title') }}
      </h3>
      <button
        type="button"
        :disabled="disabled || scanning"
        class="meowv-os-secondary-button min-h-0 px-3 py-1.5"
        data-folder-choose
        @click="chooseFolder"
      >
        {{ t('settings.wallpaper.folder.choose') }}
      </button>
      <button
        v-if="needsPermission"
        type="button"
        :disabled="disabled || scanning"
        class="meowv-os-secondary-button min-h-0 px-3 py-1.5"
        data-folder-reconnect
        @click="reconnect"
      >
        {{ t('settings.wallpaper.folder.reconnect') }}
      </button>
      <input
        ref="input"
        type="file"
        webkitdirectory
        multiple
        accept="image/*"
        class="hidden"
        @change="chooseFallback"
      />
    </div>
    <p v-if="folderName" class="break-all text-[11px] text-[var(--text-secondary)]">{{ folderName }}</p>
    <div v-if="scanning || loading" role="status" class="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
      <span class="h-4 w-4 animate-spin rounded-full border-2 border-transparent border-t-[var(--meowv-os-accent)]" />
      {{ t('common.loading') }}
    </div>
    <p
      v-else-if="folderName && !needsPermission && !entries.length"
      class="text-[11px] text-[var(--text-muted)]"
    >
      {{ t('settings.wallpaper.folder.empty') }}
    </p>
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <button
        v-for="image in images"
        :key="image.entry.name"
        type="button"
        :disabled="disabled || scanning"
        class="group min-w-0 overflow-hidden rounded-xl border-2 border-transparent text-left shadow-md transition-all hover:-translate-y-0.5 hover:shadow-lg"
        :aria-label="image.entry.name"
        data-folder-image
        @click="openPreview(image.entry)"
      >
        <img
          :src="image.url"
          :alt="image.entry.name"
          loading="lazy"
          decoding="async"
          class="h-20 w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <span class="block truncate px-2 py-1 text-[11px] text-[var(--text-secondary)]">{{
          image.entry.name
        }}</span>
      </button>
    </div>
    <div
      v-if="entries.length"
      class="flex items-center justify-center gap-3 text-[11px] text-[var(--text-secondary)]"
    >
      <button type="button" :disabled="page === 0 || loading" data-folder-previous @click="page--">
        {{ t('settings.wallpaper.folder.previous') }}
      </button>
      <span>{{ page + 1 }} / {{ totalPages }}</span>
      <button
        type="button"
        :disabled="page + 1 >= totalPages || loading"
        data-folder-next
        @click="page++"
      >
        {{ t('settings.wallpaper.folder.next') }}
      </button>
    </div>
    <dialog
      ref="dialog"
      class="meowv-os-modal-panel m-auto max-h-[90vh] w-[min(90vw,900px)] rounded-2xl border text-[var(--text)] backdrop:bg-[var(--meowv-os-scrim)] backdrop:backdrop-blur-sm"
      data-folder-preview
      @cancel.prevent="closePreview"
      @keydown.esc.stop.prevent="closePreview"
    >
      <div v-if="preview" class="space-y-3 p-4">
        <header ref="previewHeader" class="relative isolate overflow-hidden rounded-lg bg-[var(--meowv-os-tile)] px-3 py-2"
          @pointermove="moveGlow" @pointerleave="clearGlow">
          <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
          <p class="break-all text-[12px]">{{ preview.file.name }}</p>
        </header>
        <img
          :src="preview.url"
          :alt="preview.file.name"
          class="max-h-[65vh] w-full object-contain"
        />
        <div class="flex justify-end gap-2">
          <button
            type="button"
            class="meowv-os-secondary-button !min-h-8 !py-1.5"
            @click="closePreview"
          >
            {{ t('common.cancel') }}
          </button>
          <button
            type="button"
            :disabled="disabled"
            class="meowv-os-primary-button !min-h-8 !py-1.5"
            data-folder-apply
            @click="selectPreview"
          >
            {{ t('settings.wallpaper.folder.apply') }}
          </button>
        </div>
      </div>
    </dialog>
  </div>
</template>
