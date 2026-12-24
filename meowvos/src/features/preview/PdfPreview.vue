<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { defaultT as t } from '@/i18n';
import FileInfo from './FileInfo.vue';
import FileBadge from './FileBadge.vue';
import { displayName } from './presentation';
const props = defineProps<{ file: File }>();
const emit = defineEmits<{ failed: [] }>();
const url = ref('');
onMounted(() => {
  try {
    url.value = URL.createObjectURL(props.file.slice(0, props.file.size, 'application/pdf'));
  } catch {
    emit('failed');
  }
});
onBeforeUnmount(() => {
  if (url.value) URL.revokeObjectURL(url.value);
});
</script>
<template>
  <div class="pdf">
    <FileBadge :name="file.name" />
    <FileInfo
      :name="displayName(file.name)"
      :size="file.size"
      :mime="file.type"
      :last-modified="file.lastModified"
    />
    <a
      v-if="url"
      :href="url"
      class="meowv-os-secondary-button"
      target="_blank"
      rel="noopener noreferrer"
      >{{ t('preview.pdfTab') }}</a
    >
  </div>
</template>
<style scoped>
.pdf {
  display: grid;
  min-height: 100%;
  align-content: safe center;
  justify-items: center;
  gap: var(--space-4);
  padding: var(--space-4);
}
.pdf a {
  padding: 8px 16px;
  border-radius: var(--radius-control);
  color: var(--text);
  background: var(--meowv-os-selected);
}
</style>
