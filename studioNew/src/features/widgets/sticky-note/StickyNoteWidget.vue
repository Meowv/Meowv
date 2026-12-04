<script setup lang="ts">
import type { WidgetCardProps } from '../contract'
import { computed, type CSSProperties } from 'vue'
import { UiIcon } from '@/shared/icons'
import { noteColorOptions, noteTint } from './stickyNoteUi'

/**
 * 便签卡片。
 *
 * 各颜色的半透明色调与页眉转录自参考实现 `StickyNoteWidget.tsx`
 * （`COLOR_PRESETS`），使便签颜色与原实现一致。
 */

const props = defineProps<WidgetCardProps>()
const config = computed(() => props.preview
  ? { color: 'yellow' as const, content: props.t('widget.gallery.sampleNote') }
  : props.item.widgetConfig?.widgetType === 'stickyNote' ? props.item.widgetConfig : undefined)

const emit = defineEmits<{ 'open-detail': [] }>()

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "PingFang SC", sans-serif'

const preset = computed(() => {
  const color = noteColorOptions.find(option => option.value === (config.value?.color ?? 'yellow'))?.color
    ?? noteColorOptions[0]!.color
  return {
    bg: noteTint(color, 24, 15),
    headerBg: noteTint(color, 42, 28),
    textColor: 'var(--text)',
    titleColor: 'var(--text-secondary)',
    headerTextColor: 'var(--text)',
    dotColor: 'var(--studio-accent)',
  }
})
const content = computed(() => config.value?.content ?? '')
const maxLines = computed(() => props.size === 'small' ? 3 : 8)
const displayLines = computed(() => content.value.split('\n').slice(0, maxLines.value))
const hasMore = computed(() => content.value.split('\n').length > maxLines.value)

const glassStyle = computed<CSSProperties>(() => ({
  background: preset.value.bg,
  borderRadius: 'inherit',
  backgroundClip: 'padding-box',
  isolation: 'isolate',
}))
</script>

<template>
  <button type="button" class="h-full w-full text-left" :aria-label="t('widget.stickyNote')" @click.stop="emit('open-detail')">
  <!-- small（1×2）：细页眉 + 三行纯文本 -->
  <div
    v-if="size === 'small'"
    class="flex h-full w-full cursor-pointer select-none flex-col overflow-hidden"
    :style="glassStyle"
  >
    <div class="flex shrink-0 items-center px-3" :style="{ height: '26px', background: preset.headerBg }">
      <span
        class="flex items-center gap-1 text-[11px] font-bold leading-none tracking-wide"
        :style="{ color: preset.headerTextColor }"
      ><UiIcon name="notebook" :size="12" />{{ t('widget.stickyNote.label') }}</span>
    </div>

    <div class="relative flex-1 overflow-hidden px-3 py-1.5">
      <div v-if="content" class="flex flex-col" :style="{ gap: '1px' }">
        <div
          v-for="(line, index) in displayLines"
          :key="index"
          class="truncate"
          :style="{ fontSize: '12px', lineHeight: '18px', color: preset.textColor, fontFamily: FONT }"
        >{{ line || '\u00a0' }}</div>
        <span v-if="hasMore" :style="{ fontSize: '10px', color: preset.titleColor }">···</span>
      </div>
      <span v-else :style="{ fontSize: '12px', color: preset.titleColor, opacity: 0.6, fontFamily: FONT }">
        {{ t('widget.stickyNote.empty') }}
      </span>
    </div>
  </div>

  <!-- medium（2×2）：Notes 风格横线纸卡片 -->
  <div
    v-else
    class="flex h-full w-full cursor-pointer select-none flex-col overflow-hidden"
    :style="glassStyle"
  >
    <div class="flex shrink-0 items-center justify-between px-4" :style="{ height: '32px', background: preset.headerBg }">
      <span
        class="flex items-center gap-1 text-[12px] font-bold leading-none tracking-wide"
        :style="{ color: preset.headerTextColor }"
      ><UiIcon name="notebook" :size="13" />{{ t('widget.stickyNote.label') }}</span>
      <div class="flex items-center gap-1">
        <div class="rounded-full" :style="{ width: '8px', height: '8px', background: preset.dotColor }" />
      </div>
    </div>

    <div class="relative flex-1 overflow-hidden px-4 pb-2 pt-2">
      <div class="flex flex-col" :style="{ gap: 0 }">
        <template v-if="content">
          <div
            v-for="(line, index) in displayLines"
            :key="index"
            class="relative"
            :style="{
              fontSize: '13px',
              lineHeight: '22px',
              color: preset.textColor,
              fontFamily: FONT,
            }"
          >
            <span class="block truncate">{{ line || '\u00a0' }}</span>
          </div>
        </template>
        <template v-else>
          <div
            v-for="index in 6"
            :key="index"
            :style="{ height: '22px' }"
          >
            <span
              v-if="index === 1"
              :style="{ fontSize: '13px', color: preset.titleColor, opacity: 0.5, fontFamily: FONT }"
            >{{ t('widget.stickyNote.empty') }}</span>
          </div>
        </template>
        <span
          v-if="hasMore"
          class="mt-0.5"
          :style="{ fontSize: '11px', color: preset.titleColor, opacity: 0.7 }"
        >···</span>
      </div>
    </div>
  </div>
  </button>
</template>
