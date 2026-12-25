<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
defineProps<{ hint?: string; type: 'pdf' | 'image' | 'video' }>();
</script>
<template>
  <div class="drop-hint">
    <UiIcon :name="type === 'pdf' ? 'file-text' : type === 'video' ? 'film' : 'image'" :size="34" />
    <strong>拖入或粘贴{{ type === 'pdf' ? ' PDF' : type === 'image' ? '图片' : '视频' }}</strong>
    <small>{{
      type === 'pdf'
        ? hint
        : type === 'image'
          ? '可一次选择多张，动图只读取首帧'
          : '选择片段后导出为 GIF'
    }}</small>
    <slot />
  </div>
</template>
<style scoped>
.drop-hint {
  display: flex;
  grid-column: 1/-1;
  width: 100%;
  height: 100%;
  min-height: 120px;
  gap: 6px;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  border: 1px dashed color-mix(in srgb, var(--text-secondary) 45%, transparent);
  border-radius: var(--radius-card);
  background: var(--field);
}
.drop-hint svg {
  color: var(--accent);
}
</style>
