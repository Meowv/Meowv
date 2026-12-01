<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'
import type { StickyNoteWidgetConfig } from '@/types/desktop'

/**
 * Sticky note card.
 *
 * The translucent per-colour tints, ruled lines and header strips are transcribed from the
 * reference `StickyNoteWidget.tsx` (`COLOR_PRESETS`), so a note keeps the same hue as the original.
 */

const props = defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  config?: StickyNoteWidgetConfig
  t: (key: string, params?: Record<string, string | number>) => string
}>()

interface Preset {
  bg: string
  headerBg: string
  lineColor: string
  textColor: string
  titleColor: string
  headerTextColor: string
  dotColor: string
}

const PRESETS: Record<string, Preset> = {
  yellow: {
    bg: 'linear-gradient(180deg, rgba(255,249,196,0.22) 0%, rgba(255,245,157,0.09) 100%)',
    headerBg: 'rgba(249,229,71,0.24)',
    lineColor: 'rgba(255,255,255,0.16)',
    textColor: 'rgba(255,255,255,0.84)',
    titleColor: 'rgba(255,255,255,0.68)',
    headerTextColor: 'rgba(255,255,255,0.82)',
    dotColor: 'rgba(255,255,255,0.22)',
  },
  pink: {
    bg: 'linear-gradient(180deg, rgba(252,228,236,0.22) 0%, rgba(248,187,208,0.09) 100%)',
    headerBg: 'rgba(244,143,177,0.24)',
    lineColor: 'rgba(255,255,255,0.16)',
    textColor: 'rgba(255,255,255,0.84)',
    titleColor: 'rgba(255,255,255,0.68)',
    headerTextColor: 'rgba(255,255,255,0.82)',
    dotColor: 'rgba(255,255,255,0.22)',
  },
  green: {
    bg: 'linear-gradient(180deg, rgba(232,245,233,0.22) 0%, rgba(200,230,201,0.09) 100%)',
    headerBg: 'rgba(129,199,132,0.24)',
    lineColor: 'rgba(255,255,255,0.16)',
    textColor: 'rgba(255,255,255,0.84)',
    titleColor: 'rgba(255,255,255,0.68)',
    headerTextColor: 'rgba(255,255,255,0.82)',
    dotColor: 'rgba(255,255,255,0.22)',
  },
  blue: {
    bg: 'linear-gradient(180deg, rgba(227,242,253,0.22) 0%, rgba(187,222,251,0.09) 100%)',
    headerBg: 'rgba(100,181,246,0.24)',
    lineColor: 'rgba(255,255,255,0.16)',
    textColor: 'rgba(255,255,255,0.84)',
    titleColor: 'rgba(255,255,255,0.68)',
    headerTextColor: 'rgba(255,255,255,0.82)',
    dotColor: 'rgba(255,255,255,0.22)',
  },
  purple: {
    bg: 'linear-gradient(180deg, rgba(243,229,245,0.22) 0%, rgba(225,190,231,0.09) 100%)',
    headerBg: 'rgba(186,104,200,0.24)',
    lineColor: 'rgba(255,255,255,0.16)',
    textColor: 'rgba(255,255,255,0.84)',
    titleColor: 'rgba(255,255,255,0.68)',
    headerTextColor: 'rgba(255,255,255,0.82)',
    dotColor: 'rgba(255,255,255,0.22)',
  },
  orange: {
    bg: 'linear-gradient(180deg, rgba(255,243,224,0.22) 0%, rgba(255,224,178,0.09) 100%)',
    headerBg: 'rgba(255,183,77,0.24)',
    lineColor: 'rgba(255,255,255,0.16)',
    textColor: 'rgba(255,255,255,0.84)',
    titleColor: 'rgba(255,255,255,0.68)',
    headerTextColor: 'rgba(255,255,255,0.82)',
    dotColor: 'rgba(255,255,255,0.22)',
  },
}

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "PingFang SC", sans-serif'

const preset = computed<Preset>(() => PRESETS[props.config?.color ?? 'yellow'] ?? PRESETS.yellow!)
const content = computed(() => props.config?.content ?? '')
const maxLines = computed(() => props.size === 'small' ? 3 : 8)
const displayLines = computed(() => content.value.split('\n').slice(0, maxLines.value))
const hasMore = computed(() => content.value.split('\n').length > maxLines.value)

const glassStyle = computed<CSSProperties>(() => ({
  background: preset.value.bg,
  borderRadius: 'inherit',
  backgroundClip: 'padding-box',
  isolation: 'isolate',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(255,255,255,0.06)',
}))
</script>

<template>
  <!-- small (1×2): thin header strip + three plain lines -->
  <div
    v-if="size === 'small'"
    class="flex h-full w-full cursor-pointer select-none flex-col overflow-hidden"
    :style="glassStyle"
  >
    <div class="flex shrink-0 items-center px-3" :style="{ height: '26px', background: preset.headerBg }">
      <span
        class="text-[11px] font-bold leading-none tracking-wide"
        :style="{ color: preset.headerTextColor, textShadow: '0 1px 2px rgba(0,0,0,0.2)' }"
      ><span aria-hidden="true">📝 </span>{{ t('widget.stickyNote.label') }}</span>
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

  <!-- medium (2×2): Notes-style card with ruled paper -->
  <div
    v-else
    class="flex h-full w-full cursor-pointer select-none flex-col overflow-hidden"
    :style="glassStyle"
  >
    <div class="flex shrink-0 items-center justify-between px-4" :style="{ height: '32px', background: preset.headerBg }">
      <span
        class="text-[12px] font-bold leading-none tracking-wide"
        :style="{ color: preset.headerTextColor, textShadow: '0 1px 2px rgba(0,0,0,0.2)' }"
      ><span aria-hidden="true">📝 </span>{{ t('widget.stickyNote.label') }}</span>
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
              borderBottom: `1px solid ${preset.lineColor}`,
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
            :style="{ height: '22px', borderBottom: `1px solid ${preset.lineColor}` }"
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
</template>
