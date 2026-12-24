<script setup lang="ts">
import type { ArchiveFormat } from '@/domain/fileFormats';
import { nextTick, onMounted, onBeforeUnmount, shallowRef } from 'vue';
import AppContentState from '@/shared/ui/AppContentState.vue';
import OfficePreview from './OfficePreview.vue';
import ZipBrowser from './ZipBrowser.vue';
import { readOffice, type OfficePart } from './office';
import { BlobReader, ZipReader } from '@zip.js/zip.js';
import { defaultT as t } from '@/i18n';
import { archiveTree, listEntries } from './archive';
const props = defineProps<{ file: File; formatId: ArchiveFormat; active?: boolean }>();
const emit = defineEmits<{ ready: []; member: [file: File] }>();
const parts = shallowRef<OfficePart[]>();
const error = shallowRef<string>();
const tree = shallowRef<ReturnType<typeof archiveTree>>();
const controller = new AbortController();
const extension = props.formatId;
const reader = new ZipReader(
  new BlobReader(props.file),
  extension === 'zip' ? { strictness: 'strict' } : {},
);
onBeforeUnmount(() => {
  controller.abort();
  void reader.close().catch(() => {});
});
onMounted(async () => {
  try {
    const entries = await listEntries(reader, controller.signal);
    if (extension === 'zip') tree.value = archiveTree(entries);
    else
      parts.value = await readOffice(
        entries.filter((entry) => !entry.directory),
        extension,
        controller.signal,
      );
    await nextTick();
    if (!controller.signal.aborted && (!parts.value || parts.value.some((p) => p.blocks.length)))
      emit('ready');
  } catch (reason) {
    if (controller.signal.aborted) return;
    error.value = t(
      reason instanceof RangeError
        ? 'preview.limit'
        : extension === 'zip'
          ? 'preview.archiveFailed'
          : 'preview.officeFailed',
    );
  }
});
</script>
<template>
  <OfficePreview v-if="parts" :parts="parts" @image-ready="emit('ready')" />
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
