<script setup lang="ts">
/**
 * IT tools tile.
 *
 * The original embeds `https://it-tools.tech` in a floating window (`ItToolsModal.tsx`), and this
 * widget is only the launcher. It is `small` only, exactly as the picker declares.
 *
 * Clicking opens the real tools window (see `apps/it-tools/ItToolsWindow.vue`); the tile itself shows
 * no data, so there is nothing here that could drift from the real thing.
 */

defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{ (event: 'open'): void }>()
</script>

<template>
  <button
    type="button"
    class="flex h-full w-full flex-col items-center justify-center gap-1 text-center transition-colors hover:bg-white/[0.04]"
    :aria-label="t('widget.itTools')"
    @click.stop="emit('open')"
  >
    <span class="text-[22px] leading-none">🛠️</span>
    <span class="text-[11px] font-medium text-white/80">{{ t('widget.itTools') }}</span>
    <span class="text-[9px] text-white/30">{{ t('widget.itTools.hint') }}</span>
  </button>
</template>
