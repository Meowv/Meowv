<script setup lang="ts">
import { onMounted, onBeforeUnmount, shallowRef } from 'vue';
import OfficePreview from './OfficePreview.vue';
import { readOffice, type OfficePart } from './office';
import { BlobReader, ZipReader, type FileEntry } from '@zip.js/zip.js';
import { defaultT as t } from '@/i18n';
const props = defineProps<{ file: File }>();
const emit = defineEmits<{ ready: []; failed: [] }>();
const parts = shallowRef<OfficePart[]>();
const error = shallowRef<string>();
const entries = shallowRef<{ name: string; size: number }[]>();
const controller = new AbortController();
onBeforeUnmount(() => controller.abort());
onMounted(async () => {
  const reader = new ZipReader(new BlobReader(props.file));
  try {
    const extension = props.file.name.split('.').pop()!.toLowerCase();
    const items = [];
    const files: FileEntry[] = [];
    let length = 0;
    for await (const entry of reader.getEntriesGenerator()) {
      if (controller.signal.aborted) return;
      length += entry.filename.length;
      if (items.length >= 2000 || length > 256 * 1024) throw new RangeError();
      if (!entry.directory) files.push(entry);
      items.push({ name: entry.filename, size: entry.uncompressedSize });
    }
    if (controller.signal.aborted) return;
    if (extension === 'zip') entries.value = items;
    else parts.value = await readOffice(files, extension, controller.signal);
    if (controller.signal.aborted) return;
    emit('ready');
  } catch (reason) {
    if (!controller.signal.aborted) {
      if (reason instanceof RangeError) error.value = t('preview.limit');
      else if (!/\.zip$/i.test(props.file.name)) error.value = t('preview.officeFailed');
      else emit('failed');
    }
  } finally {
    await reader.close().catch(() => {});
  }
});
</script>
<template>
  <OfficePreview v-if="parts" :parts="parts" />
  <section v-else class="archive">
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else role="status">
      {{
        t(
          !entries
            ? 'preview.loading'
            : entries.length
              ? 'preview.archive'
              : 'preview.emptyArchive',
        )
      }}
    </p>
    <ul>
      <li v-for="(entry, index) in entries" :key="index">
        <bdi>{{ entry.name }}</bdi><span>{{
          t('preview.bytes', { size: entry.size.toLocaleString() })
        }}</span>
      </li>
    </ul>
  </section>
</template>
<style scoped>
.archive {
  padding: 16px;
  user-select: text;
}
ul {
  padding: 0;
}
li {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 8px;
  border-bottom: 1px solid var(--meowv-os-divider);
}
bdi {
  overflow-wrap: anywhere;
}
span {
  white-space: nowrap;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
</style>
