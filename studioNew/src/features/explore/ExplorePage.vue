<script setup lang="ts">
import { useSettingsStore } from '@/features/desktop'
import ExploreWindow from './ExploreWindow.vue'

/** 通过 `/explore` 路由打开探索窗口时的整页宿主。 */
const { t } = useSettingsStore()
</script>

<template>
  <div class="h-full w-full">
    <ExploreWindow :t="t" />
  </div>
</template>
