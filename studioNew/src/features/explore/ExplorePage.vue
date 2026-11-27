<script setup lang="ts">
import { useRouter } from 'vue-router'
import { detectLocale, translate } from '@/features/desktop/i18n/messages'
import ExploreWindow from './ExploreWindow.vue'

/** Full-page host for the Explore window body when opened through the `/explore` route. */
const router = useRouter()
const locale = detectLocale(typeof navigator === 'undefined' ? undefined : navigator.language)
const t = (key: string, params?: Record<string, string | number>): string => translate(locale, key, params)
</script>

<template>
  <div class="h-full w-full">
    <ExploreWindow :t="t" @close="router.push('/')" />
  </div>
</template>
