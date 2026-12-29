<script setup lang="ts">
import { inject, onBeforeUnmount } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import { windowSidebarState } from '@/shared/ui/desktop-window/sidebar';
import { guideKey } from './useGuide';
defineProps<{ t: Translate }>();
const { query, searching } = inject(guideKey)!;
const sidebar = windowSidebarState('guide');
function toggle() {
  sidebar.closeDrawer();
  searching.value = !(searching.value || query.value);
  if (!searching.value) query.value = '';
}
onBeforeUnmount(() => {
  query.value = '';
  searching.value = false;
});
</script>
<template>
  <button
    v-if="sidebar.narrow"
    type="button"
    class="desktop-app-button desktop-app-button--icon"
    :aria-label="t('guide.search')"
    :aria-expanded="searching || !!query"
    @click="toggle"
  >
    <UiIcon name="search" :size="17" />
  </button>
  <DesktopSearch
    v-else
    class="guide-search"
    v-model="query"
    :label="t('guide.search')"
    :clear-label="t('common.clearSearch')"
    @keydown="
      (e) => {
        if (e.key === 'Escape' && !e.isComposing && query) {
          e.preventDefault();
          e.stopPropagation();
          query = '';
        }
      }
    "
  />
</template>
<style scoped>
.guide-search {
  width: 216px;
  --desktop-search-height: 32px;
}
</style>
