<script setup lang="ts">
/**
 * System monitor.
 *
 * Reading host CPU/memory requires the browser-extension `chrome.system.*` APIs, which do not exist
 * in studioNew (pure Web). There is no server endpoint for host metrics either, so the only honest
 * state is an explicit unavailability notice — never invented numbers.
 */

defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  t: (key: string, params?: Record<string, string | number>) => string
}>()
</script>

<template>
  <div class="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center">
    <span class="text-[18px] leading-none opacity-40">🖥️</span>
    <span class="text-[11px] font-medium text-white/55">{{ t('widget.systemMonitor') }}</span>
    <span class="text-[9px] leading-snug text-white/30">{{ t('widget.systemMonitor.webUnavailable') }}</span>
  </div>
</template>
