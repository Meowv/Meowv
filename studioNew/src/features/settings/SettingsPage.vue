<script setup lang="ts">
import { useRouter } from 'vue-router'
import SettingsWindow from './SettingsWindow.vue'
import { useSettingsStore } from '@/features/desktop/stores/settings'

/** Full-page host for the settings window when opened through the `/settings` route. */
const router = useRouter()
const { t } = useSettingsStore()
</script>

<template>
  <div class="relative h-full w-full bg-[#161819] text-white">
    <button
      type="button"
      class="absolute right-4 top-3 z-10 rounded-lg bg-white/10 px-3 py-1.5 text-[12px] text-white/70 hover:bg-white/20"
      @click="router.push('/')"
    >
      {{ t('auth.backToDesktop') }}
    </button>
    <SettingsWindow />
  </div>
</template>
