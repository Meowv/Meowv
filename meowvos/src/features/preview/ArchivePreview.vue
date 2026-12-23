<script setup lang="ts">
import { onMounted, onBeforeUnmount, shallowRef } from 'vue';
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
  <section class="archive">
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-else-if="parts">
      <p class="note">{{ t('preview.partialOffice') }}</p>
      <article v-for="(part, i) in parts" :key="i">
        <h3 v-if="parts.length > 1">{{ part.name }}</h3>
        <pre>{{ part.lines.join('\n') }}</pre>
      </article>
    </template>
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
article {
  max-width: 80ch;
  margin: 1em auto;
  line-height: 1.8;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: inherit;
  tab-size: 10;
}
.note {
  color: var(--text-muted);
  font-size: var(--text-caption-size, 12px);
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
