<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { clampStickyNoteContent, countCodePoints, DESKTOP_LIMITS, type DesktopItem, type StickyNoteColor } from '@/types/desktop'
import { useDesktopStore } from '../stores/desktop'
import { showNoteColorPicker } from './stickyNoteUi'

/**
 * Sticky note editor body.
 *
 * The ruled-paper textarea, colour tints and toolbar/status strips are transcribed from the
 * reference `StickyNoteModal.tsx`. The window chrome is the shared `WindowFrame`, so only the
 * inner surface carries the note colours.
 */

const props = defineProps<{
  item: DesktopItem
  t: (key: string, params?: Record<string, string | number>) => string
}>()

interface ColorStyle {
  bg: string
  headerBg: string
  textColor: string
  placeholderColor: string
  lineColor: string
  toolbarBg: string
}

const COLOR_STYLES: Record<StickyNoteColor, ColorStyle> = {
  yellow: {
    bg: '#FFF9C4', headerBg: '#F9E547', textColor: '#5D4E37', placeholderColor: '#B8A66A',
    lineColor: 'rgba(200,180,80,0.2)', toolbarBg: '#FFF59D',
  },
  pink: {
    bg: '#FCE4EC', headerBg: '#F48FB1', textColor: '#6D3B4F', placeholderColor: '#C77D97',
    lineColor: 'rgba(200,100,130,0.15)', toolbarBg: '#F8BBD0',
  },
  green: {
    bg: '#E8F5E9', headerBg: '#81C784', textColor: '#3E5F3E', placeholderColor: '#7BAF7B',
    lineColor: 'rgba(100,160,100,0.15)', toolbarBg: '#C8E6C9',
  },
  blue: {
    bg: '#E3F2FD', headerBg: '#64B5F6', textColor: '#37586E', placeholderColor: '#7BAAC8',
    lineColor: 'rgba(80,140,200,0.15)', toolbarBg: '#BBDEFB',
  },
  purple: {
    bg: '#F3E5F5', headerBg: '#BA68C8', textColor: '#5A3D6A', placeholderColor: '#A07AB0',
    lineColor: 'rgba(150,100,170,0.15)', toolbarBg: '#E1BEE7',
  },
  orange: {
    bg: '#FFF3E0', headerBg: '#FFB74D', textColor: '#6D4C2F', placeholderColor: '#C89A5E',
    lineColor: 'rgba(200,150,70,0.15)', toolbarBg: '#FFE0B2',
  },
}

const SWATCHES: ReadonlyArray<{ key: StickyNoteColor; color: string; bg: string }> = [
  { key: 'yellow', color: '#F9E547', bg: '#FFF9C4' },
  { key: 'pink', color: '#F48FB1', bg: '#FCE4EC' },
  { key: 'green', color: '#81C784', bg: '#E8F5E9' },
  { key: 'blue', color: '#64B5F6', bg: '#E3F2FD' },
  { key: 'purple', color: '#BA68C8', bg: '#F3E5F5' },
  { key: 'orange', color: '#FFB74D', bg: '#FFF3E0' },
]

const desktop = useDesktopStore()
const textarea = ref<HTMLTextAreaElement | null>(null)
const config = computed(() => props.item.widgetConfig?.widgetType === 'stickyNote' ? props.item.widgetConfig : undefined)
const content = computed(() => config.value?.content ?? '')
const color = computed<StickyNoteColor>(() => config.value?.color ?? 'yellow')
const styles = computed(() => COLOR_STYLES[color.value])
const length = computed(() => countCodePoints(content.value))
let hasSnapshot = false
let composing = false

onMounted(() => {
  showNoteColorPicker.value = false
  const editor = textarea.value
  if (editor?.closest('[data-window-frame]')?.contains(document.activeElement)) {
    editor.focus({ preventScroll: true })
  }
})

function update(nextContent: string, nextColor: StickyNoteColor): void {
  if (nextContent === content.value && nextColor === color.value) return
  if (!hasSnapshot) {
    desktop.saveSnapshot()
    hasSnapshot = true
  }
  desktop.updateWidgetConfig(props.item.id, { widgetType: 'stickyNote', content: nextContent, color: nextColor })
}

function beginComposition(): void {
  composing = true
}

function finishComposition(event: CompositionEvent): void {
  composing = false
  onInput(event)
}

function onInput(event: Event): void {
  if (composing) return
  const target = event.target as HTMLTextAreaElement
  const safe = clampStickyNoteContent(target.value)
  if (target.value !== safe) target.value = safe
  update(safe, color.value)
}
</script>

<template>
  <div
    class="flex h-full min-h-0 flex-col"
    :style="{ background: styles.bg }"
    data-sticky-note-editor
  >
    <div
      v-if="showNoteColorPicker"
      role="group"
      :aria-label="t('widget.stickyNote.color')"
      class="flex shrink-0 items-center justify-center gap-3 px-4 py-3"
      :style="{ background: styles.toolbarBg, borderBottom: '1px solid rgba(0,0,0,0.06)' }"
    >
      <button
        v-for="swatch in SWATCHES"
        :key="swatch.key"
        type="button"
        :aria-label="t('widget.stickyNote.color.' + swatch.key)"
        :aria-pressed="color === swatch.key"
        :data-note-color="swatch.key"
        class="relative h-8 w-8 rounded-full transition-transform hover:scale-110"
        :style="{
          background: swatch.color,
          boxShadow: color === swatch.key
            ? `0 0 0 3px ${swatch.bg}, 0 0 0 5px ${swatch.color}`
            : '0 1px 3px rgba(0,0,0,0.2)',
        }"
        @click="update(content, swatch.key)"
      >
        <svg
          v-if="color === swatch.key"
          class="absolute inset-0 m-auto"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="rgba(0,0,0,0.5)"
          stroke-width="3"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </button>
    </div>

    <div class="relative min-h-0 flex-1 overflow-hidden">
      <textarea
        ref="textarea"
        class="absolute inset-0 h-full w-full resize-none border-0 p-4 leading-[28px] outline-none"
        :aria-label="t('widget.stickyNote.content')"
        :placeholder="t('widget.stickyNote.empty')"
        :value="content"
        spellcheck="false"
        :style="{
          background: 'transparent',
          color: styles.textColor,
          fontSize: '15px',
          caretColor: styles.textColor,
          backgroundImage: `repeating-linear-gradient(transparent, transparent 27px, ${styles.lineColor} 27px, ${styles.lineColor} 28px)`,
          backgroundPositionY: '15px',
        }"
        @compositionstart="beginComposition"
        @compositionend="finishComposition"
        @input="onInput"
      />
    </div>

    <div
      class="flex shrink-0 items-center justify-between px-4 py-2"
      :style="{ background: styles.toolbarBg, borderTop: '1px solid rgba(0,0,0,0.06)' }"
    >
      <span class="text-[11px] tabular-nums" :style="{ color: 'rgba(0,0,0,0.35)' }">
        {{ t('widget.stickyNote.count', { length, limit: DESKTOP_LIMITS.maxStickyNoteCodePoints, lines: content.split('\n').length }) }}
      </span>
      <span class="text-[11px]" :style="{ color: 'rgba(0,0,0,0.25)' }">
        {{ t('widget.stickyNote.autoSave') }}
      </span>
    </div>
  </div>
</template>
