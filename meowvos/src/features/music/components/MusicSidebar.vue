<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import type { Translate } from '@/i18n';
import type { MusicSection } from '../types';

defineProps<{
  active: MusicSection | 'search' | 'lyrics';
  t: Translate;
}>();
const emit = defineEmits<{ select: [section: MusicSection] }>();
const sections: Array<{
  id: MusicSection;
  labelKey: string;
  icon: 'sparkles' | 'calendar' | 'heart-pulse' | 'bar-chart' | 'playlist';
}> = [
  { id: 'recommend', labelKey: 'music.recommend', icon: 'sparkles' },
  { id: 'daily', labelKey: 'music.daily', icon: 'calendar' },
  { id: 'radio', labelKey: 'music.radio', icon: 'heart-pulse' },
  { id: 'chart', labelKey: 'music.chart', icon: 'bar-chart' },
  { id: 'queue', labelKey: 'music.queue', icon: 'playlist' },
];
</script>

<template>
  <aside class="music-sidebar">
    <nav class="media-nav">
      <span class="media-nav-heading">{{ t('media.discover') }}</span>
      <button
        v-for="section in sections"
        :key="section.id"
        type="button"
        class="media-nav-item music-nav-item"
        :class="{ 'is-active': active === section.id }"
        :aria-current="active === section.id ? 'page' : undefined"
        @click="emit('select', section.id)"
      >
        <UiIcon :name="section.icon" :size="16" />
        <span>{{ t(section.labelKey) }}</span>
      </button>
    </nav>
  </aside>
</template>

<style scoped>
.music-sidebar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 0 16px;

  height: 100%;
  min-height: 0;
}

@container media-app (max-width:720px) {
  .music-sidebar {
    padding: 0;
  }
}
</style>
