<script setup lang="ts">
import type { WidgetCardProps } from '../contract'
defineProps<WidgetCardProps>()
const emit = defineEmits<{ 'open-detail': [] }>()
</script>

<template>
  <button
    type="button"
    class="flex h-full w-full select-none items-center justify-center gap-3 overflow-hidden px-4 text-left"
    :aria-label="t('widget.calculator')"
    @click.stop="emit('open-detail')"
  >
    <span
      class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
      style="background: linear-gradient(135deg, #f97316 0%, #fb923c 50%, #fdba74 100%); box-shadow: 0 2px 8px rgba(249,115,22,0.4)"
      aria-hidden="true"
    >
      <span class="text-[20px] leading-none">🧮</span>
    </span>
    <span class="flex min-w-0 flex-col justify-center" :style="{ gap: '3px' }">
      <span class="truncate text-[15px] font-semibold leading-none tracking-tight text-white/90">{{ t('widget.calculator') }}</span>
      <span class="truncate text-[11px] leading-none text-white/45">{{ t('widget.calculator.open') }}</span>
    </span>
  </button>
</template>
