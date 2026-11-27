<script setup lang="ts">
import { computed } from 'vue'
import type { StickyNoteWidgetConfig } from '@/types/desktop'
import { STICKY_NOTE_COLORS } from '../registry/widgetRegistry'

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: StickyNoteWidgetConfig
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const color = computed(() => STICKY_NOTE_COLORS[props.config?.color ?? 'blue'] ?? STICKY_NOTE_COLORS.blue)
const content = computed(() => props.config?.content ?? '')
const maxLines = computed(() => props.size === 'small' ? 3 : 8)
const lines = computed(() => content.value ? content.value.split('\n').slice(0, maxLines.value) : Array(props.size === 'small' ? 1 : 6).fill(''))
const hasMore = computed(() => content.value.split('\n').length > maxLines.value)
</script>

<template>
  <div
    class="flex h-full w-full flex-col overflow-hidden text-white"
    :style="{ background: 'linear-gradient(180deg, ' + color + '38, ' + color + '17)' }"
  >
    <div
      class="flex shrink-0 items-center justify-between px-3"
      :class="size === 'small' ? 'h-[26px]' : 'h-8'"
      :style="{ backgroundColor: color + '3d' }"
    >
      <span class="text-xs font-semibold text-white/85"><span aria-hidden="true">📝 </span>{{ t('widget.stickyNote.label') }}</span>
      <span class="h-2 w-2 rounded-full bg-white/25" aria-hidden="true" />
    </div>
    <div class="min-h-0 flex-1 overflow-hidden px-4 pb-2 pt-2">
      <p
        v-for="(line, index) in lines"
        :key="index"
        class="truncate text-[13px] text-white/85"
        :class="size === 'small' ? 'leading-[18px]' : 'h-[22px] border-b border-white/15 leading-[22px]'"
      >
        <span v-if="!content && index === 0" class="text-white/50">{{ t('widget.stickyNote.empty') }}</span>
        <template v-else>{{ line || '\u00a0' }}</template>
      </p>
      <span v-if="hasMore" class="text-xs text-white/60">···</span>
    </div>
  </div>
</template>
