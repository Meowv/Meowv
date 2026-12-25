<script setup lang="ts">
import {
  IMAGE_EXTENSIONS,
  archiveName,
  SQLITE_EXTENSIONS,
  VIDEO_EXTENSIONS,
  AUDIO_EXTENSIONS,
  sourceExtensions,
  previewNames,
} from '@/domain/fileFormats';
import { computed } from 'vue';
import { UiIcon } from '@/shared/icons';
const props = defineProps<{ name: string; thumbnail?: string; compact?: boolean }>();
const ext = computed(() => props.name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toUpperCase());
const icon = computed(() => {
  const type = ext.value ?? '';
  const id = type.toLowerCase();
  if (IMAGE_EXTENSIONS.some((x) => x === id)) return 'image';
  if (VIDEO_EXTENSIONS.some((x) => x === id)) return 'player-play';
  if (AUDIO_EXTENSIONS.some((x) => x === id)) return 'music';
  if (type === 'PDF') return 'file-text';
  if (/^(EPUB|CBZ|MOBI|AZW3)$/.test(type)) return 'book-open';
  if (
    sourceExtensions.has(id) ||
    (previewNames.has(props.name.toLowerCase()) &&
      !['readme', 'license'].includes(props.name.toLowerCase()))
  )
    return 'code';
  if (SQLITE_EXTENSIONS.some((x) => x === id) || /^(TSV|CSV|XLSX|XLS|ODS)$/.test(type))
    return 'table';
  if (/^(JSONC?|JSONL|NDJSON|HTML|XML|CSS|SQL|PROPS|TARGETS|SLN)$/.test(type)) return 'code';
  return archiveName(props.name) ? 'folder' : 'file-text';
});
const tone = computed(() => {
  const type = ext.value ?? '';
  if (type === 'PDF') return 'pdf';
  if (/^(EPUB|CBZ|MOBI|AZW3)$/.test(type)) return 'book';
  if (/^(DOCX?|ODT|RTF|PPTX?|ODP)$/.test(type)) return 'doc';
  if (/^(MD|MARKDOWN|TXT|LOG)$/.test(type)) return 'text';
  return undefined;
});
</script>
<template>
  <span class="badge" :class="{ compact }" :data-icon="icon" :data-tone="tone" aria-hidden="true">
    <img v-if="thumbnail" :src="thumbnail" alt="" draggable="false" />
    <template v-else
      ><UiIcon :name="icon" :size="compact ? 18 : 20" /><small v-if="ext && !compact">{{
        ext
      }}</small></template
    >
  </span>
</template>
<style scoped>
.badge {
  --ink: var(--text-muted);
  width: 42px;
  height: 48px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 3px;
  border-radius: 9px;
  color: var(--ink);
  background: color-mix(in srgb, var(--ink) 11%, transparent);
}
.badge.compact {
  width: 30px;
  height: 32px;
  border-radius: 8px;
  gap: 0;
}
.badge[data-icon='image'],
.badge[data-icon='player-play'] {
  --ink: var(--meowv-os-accent);
}
.badge[data-icon='table'] {
  --ink: light-dark(#14794e, #65d59a);
}
.badge[data-icon='code'],
.badge[data-icon='music'] {
  --ink: light-dark(#7c47af, #c39aff);
}
.badge[data-icon='folder'] {
  --ink: light-dark(#96600c, #f3bd6f);
}
.badge[data-tone='pdf'] {
  --ink: light-dark(#bf4139, #ff9085);
}
.badge[data-tone='book'] {
  --ink: light-dark(#b3560d, #f5a664);
}
.badge[data-tone='doc'] {
  --ink: light-dark(#1d6fd1, #7cb8ff);
}
.badge[data-tone='text'] {
  --ink: light-dark(#4a6478, #a9bfd1);
}
small {
  font-size: var(--text-micro-size);
  font-weight: 700;
  line-height: 1;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: inherit;
}
</style>
