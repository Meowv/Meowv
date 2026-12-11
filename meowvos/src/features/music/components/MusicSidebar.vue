<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import type { Translate } from '@/i18n';
import type { MusicAccessState, MusicSection } from '../types';

defineProps<{
  active: MusicSection | 'search';
  access: MusicAccessState | null;
  t: Translate;
}>();
const emit = defineEmits<{ select: [section: MusicSection] }>();
const sections: Array<{
  id: MusicSection;
  labelKey: string;
  icon: 'music' | 'heart-pulse' | 'bar-chart' | 'playlist';
}> = [
  { id: 'recommend', labelKey: 'music.recommend', icon: 'music' },
  { id: 'radio', labelKey: 'music.radio', icon: 'heart-pulse' },
  { id: 'chart', labelKey: 'music.chart', icon: 'bar-chart' },
  { id: 'queue', labelKey: 'music.queue', icon: 'playlist' },
];
</script>

<template>
  <aside class="music-sidebar">
    <h1>{{ t('music.title') }}</h1>
    <nav>
      <button
        v-for="section in sections"
        :key="section.id"
        type="button"
        class="music-nav-item"
        :class="{ 'is-active': active === section.id }"
        :aria-current="active === section.id ? 'page' : undefined"
        @click="emit('select', section.id)"
      >
        <UiIcon :name="section.icon" :size="16" />
        <span>{{ t(section.labelKey) }}</span>
      </button>
    </nav>
    <p v-if="access?.available" class="music-access" :class="{ 'is-granted': access.granted }">
      {{ t(access.granted ? 'music.membership.granted' : 'music.membership.none') }}
    </p>
  </aside>
</template>

<style scoped>
.music-sidebar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 10px;
  border-inline-end: 1px solid var(--meowv-os-divider);
  background: light-dark(rgb(248 250 253 / 72%), rgb(21 26 36 / 52%));
  min-height: 0;
}

.music-sidebar h1 {
  margin: 0 8px 8px;
  font-size: 16px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.music-sidebar nav {
  display: grid;
  gap: 2px;
}

.music-nav-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 13px;
  text-align: start;
  cursor: pointer;
}

.music-nav-item:hover {
  background: var(--meowv-os-hover);
  color: var(--text);
}

.music-nav-item.is-active {
  background: var(--meowv-os-selected);
  color: var(--text);
  font-weight: 600;
}

.music-access {
  margin: auto 8px 0;
  color: var(--text-subtle);
  font-size: 10px;
  line-height: 1.4;
}

.music-access.is-granted {
  color: var(--meowv-os-success);
}

@media (max-width: 640px) {
  .music-sidebar {
    flex-direction: row;
    align-items: center;
    padding: 8px 10px;
    border-inline-end: 0;
    border-bottom: 1px solid var(--meowv-os-divider);
    overflow-x: auto;
  }

  .music-sidebar h1,
  .music-access {
    display: none;
  }

  .music-sidebar nav {
    display: flex;
    gap: 2px;
  }

  .music-nav-item {
    white-space: nowrap;
  }
}
</style>
