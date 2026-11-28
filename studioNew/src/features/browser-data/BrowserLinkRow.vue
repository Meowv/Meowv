<script setup lang="ts">
defineProps<{
  title: string
  url: string
  detail?: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()
defineEmits<{ copy: []; remove: [] }>()
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-center gap-1 rounded-lg bg-white/5 px-3 py-2">
    <a :href="url" :title="url" target="_blank" rel="noopener noreferrer"
      class="min-w-[7rem] flex-1 rounded px-1 py-0.5 hover:bg-white/10"
    >
      <span class="block truncate text-[13px] text-white/85">{{ title || url }}</span>
      <span v-if="detail" class="block truncate text-[11px] text-white/50">{{ detail }}</span>
    </a>
    <div class="ml-auto flex gap-1 text-xs">
      <button type="button" data-browser-copy class="rounded px-2 py-1 text-white/70 hover:bg-white/10"
        :aria-label="t('browserData.action.copyTitle', { title: title || url })" @click="$emit('copy')"
      >{{ t('browserData.action.copy') }}</button>
      <button type="button" data-browser-remove class="rounded px-2 py-1 text-red-300 hover:bg-red-500/15"
        :aria-label="t('browserData.action.removeTitle', { title: title || url })" @click="$emit('remove')"
      >{{ t('browserData.action.remove') }}</button>
    </div>
  </div>
</template>
