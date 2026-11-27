<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useSettingsStore } from '@/features/desktop'
import ExploreWindow from './ExploreWindow.vue'

/** Full-page host for the Explore window body when opened through the `/explore` route. */
const router = useRouter()
const { t } = useSettingsStore()
</script>

<template>
  <div class="h-full w-full">
    <ExploreWindow :t="t" @close="router.push('/')" />
  </div>
</template>
