<script setup lang="ts">
/**
 * IT tools tile.
 *
 * The original embeds `https://it-tools.tech` in a floating window (`ItToolsModal.tsx`), and this
 * widget is only the launcher. Tile geometry and the gradient badge are from `DesktopWidget.tsx`.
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
    class="flex h-full w-full select-none items-center justify-center gap-3 overflow-hidden px-4"
    :aria-label="t('widget.itTools')"
    @click.stop="emit('open')"
  >
    <span
      class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
      style="background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #a78bfa 100%); box-shadow: 0 2px 8px rgba(99,102,241,0.4)"
      aria-hidden="true"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
      </svg>
    </span>
    <span class="flex min-w-0 flex-col justify-center" :style="{ gap: '3px' }">
      <span class="truncate text-[15px] font-semibold leading-none tracking-tight text-white/90">IT Tools</span>
      <span class="truncate text-[11px] leading-none text-white/45">{{ t('widget.itTools.hint') }}</span>
    </span>
  </button>
</template>
