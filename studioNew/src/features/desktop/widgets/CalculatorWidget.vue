<script setup lang="ts">
defineProps<{ t: (key: string) => string }>()
const emit = defineEmits<{ open: [] }>()
</script>

<template>
  <button
    type="button"
    class="flex h-full w-full items-center justify-center gap-2 overflow-hidden px-2 text-left"
    :aria-label="t('widget.calculator')"
    @click.stop="emit('open')"
  >
    <span class="shrink-0 rounded-xl bg-orange-500/30 p-2 text-lg" aria-hidden="true">🧮</span>
    <span class="min-w-0">
      <span class="block truncate text-xs font-semibold text-white/90">{{ t('widget.calculator') }}</span>
      <span class="block truncate text-[10px] text-white/65">{{ t('widget.calculator.open') }}</span>
    </span>
  </button>
</template>
