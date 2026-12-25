<script setup lang="ts">
import { runTask } from './specialTask';
import { isPacked, type ArchiveFormat } from '@/domain/fileFormats';
import { nextTick, onMounted, onBeforeUnmount, shallowRef } from 'vue';
import AppContentState from '@/shared/ui/AppContentState.vue';
import OfficePreview from './OfficePreview.vue';
import ZipBrowser from './ZipBrowser.vue';
import { readOffice, type OfficePart } from './office';
import { BlobReader, ZipReader } from '@zip.js/zip.js';
import { defaultT as t } from '@/i18n';
import ComicPreview from './ComicPreview.vue';
import { readPublication } from './publication';
import { archiveTree, listEntries, comicPages } from './archive';
const props = defineProps<{
  file: File;
  formatId: ArchiveFormat;
  active?: boolean;
  foreground?: boolean;
}>();
const emit = defineEmits<{ ready: []; member: [file: File] }>();
const pages = shallowRef<ReturnType<typeof comicPages>>();
const parts = shallowRef<OfficePart[]>();
const error = shallowRef<string>();
const tree = shallowRef<ReturnType<typeof archiveTree>>();
const controller = new AbortController();
const extension = props.formatId;
function isPublication(kind: ArchiveFormat): kind is 'epub' | 'odt' | 'ods' | 'odp' {
  return kind === 'epub' || kind === 'ods' || kind === 'odt' || kind === 'odp';
}
const reader = isPacked(extension)
  ? undefined
  : new ZipReader(
      new BlobReader(props.file),
      extension === 'zip' || extension === 'cbz' ? { strictness: 'strict' } : {},
    );
onBeforeUnmount(() => {
  controller.abort();
  void reader?.close().catch(() => {});
});
onMounted(async () => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (isPublication(extension)) {
    timer = setTimeout(() => {
      error.value = t('preview.limit');
      controller.abort();
    }, 15000);
  }
  try {
    if (isPacked(extension)) {
      const file = props.file;
      const list = await runTask({ kind: 'list', file, format: extension }, controller.signal);
      tree.value = archiveTree(
        list.map(({ filename, size, index, directory, encrypted }) => {
          const base = { filename, externalFileAttributes: 0 };
          if (directory) return { ...base, directory: true as const };
          return {
            ...base,
            directory: false as const,
            encrypted,
            uncompressedSize: size,
            compressedSize: file.size,
            read: (signal: AbortSignal) =>
              runTask({ kind: 'extract', format: extension, file, index }, signal),
          };
        }),
      );
      await nextTick();
      if (!controller.signal.aborted) emit('ready');
      return;
    }
    const entries = await listEntries(reader!, controller.signal);
    const files = entries.filter((entry) => !entry.directory);
    if (extension === 'cbz') {
      const list = comicPages(entries);
      if (!list.length) error.value = t('preview.comicEmpty');
      else pages.value = list;
      return;
    }
    if (extension === 'zip') tree.value = archiveTree(entries);
    else if (isPublication(extension))
      parts.value = await readPublication(files, extension, controller.signal);
    else parts.value = await readOffice(files, extension, controller.signal);
    await nextTick();
    if (!controller.signal.aborted && (!parts.value || parts.value.some((p) => p.blocks.length)))
      emit('ready');
  } catch (reason) {
    if (controller.signal.aborted) return;
    error.value = t(
      reason instanceof RangeError
        ? 'preview.limit'
        : isPacked(extension) || extension === 'zip' || extension === 'cbz'
          ? 'preview.archiveFailed'
          : isPublication(extension)
            ? 'preview.bookFailed'
            : 'preview.officeFailed',
    );
  } finally {
    clearTimeout(timer);
  }
});
</script>
<template>
  <ComicPreview v-if="pages" :pages="pages" :foreground="!!foreground" @ready="emit('ready')" />
  <OfficePreview
    v-else-if="parts"
    :odf="extension.startsWith('od')"
    :parts="parts"
    @image-ready="emit('ready')"
  />
  <ZipBrowser
    v-else-if="tree"
    :tree="tree"
    :active="active !== false"
    @member="emit('member', $event)"
  />
  <AppContentState
    v-else
    :kind="error ? 'error' : 'loading'"
    :label="error || t('preview.loading')"
  />
</template>
