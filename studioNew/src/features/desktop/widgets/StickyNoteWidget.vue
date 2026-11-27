<script setup lang="ts">
import { computed } from 'vue'
import type { StickyNoteWidgetConfig } from '@/types/desktop'

/**
 * Sticky note.
 *
 * Colours match the original preset keys (yellow/pink/green/blue/purple/orange) rendered as a soft
 * translucent wash so the glass frame stays visible. Content is plain text — the original never
 * rendered markdown, so rendering it as HTML here would be an injection surface for no benefit.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: StickyNoteWidgetConfig
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const COLOR_WASH: Record<string, string> = {
  yellow: 'rgba(230, 200, 90, 0.16)',
  pink: 'rgba(214, 120, 160, 0.16)',
  green: 'rgba(90, 190, 140, 0.16)',
  blue: 'rgba(90, 150, 220, 0.16)',
  purple: 'rgba(150, 120, 220, 0.16)',
  orange: 'rgba(230, 150, 80, 0.16)',
}

const background = computed(() => COLOR_WASH[props.config?.color ?? 'blue'] ?? COLOR_WASH.blue!)
const content = computed(() => props.config?.content ?? '')
const isEmpty = computed(() => content.value.trim() === '')
const lines = computed(() => content.value.split('\n'))
</script>

<template>
  <div class="relative flex h-full w-full flex-col overflow-hidden" :style="{ backgroundColor: background }">
    <div class="flex items-center justify-between px-3 pt-2">
      <span class="text-[10px] font-medium uppercase tracking-[0.08em] text-white/45">
        {{ t('widget.stickyNote.label') }}
      </span>
      <span class="text-[10px] tabular-nums text-white/25">{{ Array.from(content).length }}/1000</span>
    </div>

    <div class="min-h-0 flex-1 overflow-hidden px-3 pb-2 pt-1">
      <p v-if="isEmpty" class="text-[12px] leading-relaxed text-white/35">{{ t('widget.stickyNote.empty') }}</p>
      <p v-else class="space-y-0.5 text-[12px] leading-relaxed text-white/85">
        <span v-for="(line, index) in lines" :key="index" class="block truncate">{{ line || '\u00A0' }}</span>
      </p>
    </div>
  </div>
</template>
