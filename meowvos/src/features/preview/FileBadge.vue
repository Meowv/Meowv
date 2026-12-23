<script setup lang="ts">
import { computed } from 'vue';
import { UiIcon } from '@/shared/icons';
const props = defineProps<{ name: string; thumbnail?: string }>();
const ext = computed(() => props.name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toUpperCase());
const icon = computed(() => {
  const type = ext.value ?? '';
  if (/^(PNG|JPE?G|GIF|WEBP|AVIF|BMP|TIFF?)$/.test(type)) return 'image';
  if (/^(MP3|WAV|OGG|OPUS|M4A)$/.test(type)) return 'music';
  if (/^(PDF|EPUB|CBZ)$/.test(type)) return 'book-open';
  if (/^(TSV|CSV|XLSX)$/.test(type)) return 'table';
  if (/^(JS|TS|JSON|HTML|XML|CSS|PY|VUE|SQL|SH)$/.test(type)) return 'code';
  return type === 'ZIP' ? 'folder' : 'file-text';
});
</script>
<template>
  <span class="badge" :data-icon="icon" aria-hidden="true">
    <img v-if="thumbnail" :src="thumbnail" alt="" draggable="false" />
    <template v-else
      ><UiIcon :name="icon" :size="20" /><small v-if="ext">{{ ext }}</small></template
    >
  </span>
</template>
<style scoped>
.badge {
  --ink: var(--meowv-os-accent);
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
.badge[data-icon='book-open'] {
  --ink: light-dark(#bf4139, #ff9085);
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
small {
  font-size: 9px;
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
