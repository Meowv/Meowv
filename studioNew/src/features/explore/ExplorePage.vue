<script setup lang="ts">
import { useSettingsStore } from '@/features/desktop'
import ExploreWindow from './ExploreWindow.vue'

/** Full-page host for the Explore window body when opened through the `/explore` route. */
const { t } = useSettingsStore()
</script>

<template>
  <div class="h-full w-full">
    <ExploreWindow :t="t" />
  </div>
</template>
