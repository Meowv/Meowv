<script setup lang="ts">
import type { WidgetCardProps } from '../contract'
import { AppIcon } from '@/shared/icons'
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
    <AppIcon name="calculator" :size="44" />
    <span class="flex min-w-0 flex-col justify-center" :style="{ gap: '3px' }">
      <span class="truncate text-[15px] font-semibold leading-none tracking-tight text-[var(--text)]">{{ t('widget.calculator') }}</span>
      <span class="truncate text-[11px] leading-none text-[var(--text-muted)]">{{ t('widget.calculator.open') }}</span>
    </span>
  </button>
</template>
