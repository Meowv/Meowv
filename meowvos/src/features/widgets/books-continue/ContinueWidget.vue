<script setup lang="ts">
import { computed } from 'vue';
import type { WidgetCardProps } from '../contract';
import { BookCover, useShelf } from '@/features/books';
import { AppIcon } from '@/shared/icons';
import { fileId } from '@/core/files/sessions';
const props = defineProps<WidgetCardProps>();
const emit = defineEmits<{ 'open-app': [string, string?] }>();
const shelf = props.preview ? undefined : useShelf();
const book = computed(() => shelf?.recent[0]);
</script>
<template>
  <button class="continue" @click.stop="!preview && emit('open-app', 'books', fileId())">
    <span>{{ t('widget.booksContinue') }}</span>
    <BookCover
      v-if="book || preview"
      :image="book?.cover"
      :title="book?.title ?? t('widget.booksContinue.sample')"
    />
    <AppIcon v-else name="books" size="42%" />
    <strong class="truncate">{{
      book?.title ?? (preview ? t('widget.booksContinue.sample') : t('widget.booksContinue.open'))
    }}</strong>
    <small v-if="book || preview"
      >{{ Math.round((book?.progress ?? 0.36) * 100) }}% ·
      {{
        preview || book?.handle || book?.builtin
          ? t('widget.booksContinue')
          : t('widget.booksContinue.reselect')
      }}</small
    >
  </button>
</template>
<style scoped>
.continue {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4%;
  background: linear-gradient(135deg, light-dark(#ffe6c8, #543625), light-dark(#f4d8b3, #35251d));
  color: light-dark(#603821, #ffe6c8);
  font-size: var(--text-control-size);
  flex-direction: column;
  padding: 6%;
}
.continue :deep(.book-cover) {
  height: 50%;
  flex: none;
}
strong {
  max-width: 100%;
}
small {
  opacity: 0.8;
}
span {
  font-weight: 600;
}
</style>
