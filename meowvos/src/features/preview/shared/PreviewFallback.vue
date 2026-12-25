<script setup lang="ts">
import { defaultT as t } from '@/i18n';
import AppContentState from '@/shared/ui/AppContentState.vue';
import FileInfo from './FileInfo.vue';
import { displayName } from './presentation';

defineProps<{ file: File; message: string }>();
</script>
<template>
  <section class="fallback">
    <AppContentState kind="empty" :label="t('preview.infoOnly')" :detail="message" />
    <FileInfo
      :name="displayName(file.name)"
      :size="file.size"
      :mime="file.type"
      :last-modified="file.lastModified"
    />
  </section>
</template>
<style scoped>
.fallback {
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
}
</style>
