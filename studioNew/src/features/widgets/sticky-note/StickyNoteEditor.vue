<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { computed, onMounted, ref } from 'vue'
import { DESKTOP_LIMITS } from '@/domain/desktop'
import { type StickyNoteColor } from '@/domain/widget'
import { clampStickyNoteContent, countCodePoints } from './content'
import type { WidgetDetailProps, WidgetDetailEvents } from '../contract'
import { noteColorOptions, noteHeaderColor, noteTint, type NoteWindowState } from './stickyNoteUi'

/**
 * 便签编辑界面主体。
 *
 * 横线纸文本域、颜色与工具栏/状态条转录自参考实现 `StickyNoteModal.tsx`。
 * 窗口外框复用共享的 `WindowFrame`，因此只有内部区域带便签颜色。
 */

const props = defineProps<WidgetDetailProps & { detailState: NoteWindowState }>()
const emit = defineEmits<WidgetDetailEvents>()

const textarea = ref<HTMLTextAreaElement | null>(null)
const config = computed(() => props.item.widgetConfig?.widgetType === 'stickyNote' ? props.item.widgetConfig : undefined)
const content = computed(() => config.value?.content ?? '')
const color = computed<StickyNoteColor>(() => config.value?.color ?? 'yellow')
const paper = computed(() => noteTint(noteHeaderColor(props.item), 28, 12))
const toolbar = computed(() => noteTint(noteHeaderColor(props.item), 40, 21))
const length = computed(() => countCodePoints(content.value))
let hasSnapshot = false
let composing = false

onMounted(() => {
  const editor = textarea.value
  if (editor?.closest('[data-window-frame]')?.contains(document.activeElement)) {
    editor.focus({ preventScroll: true })
  }
})

function update(nextContent: string, nextColor: StickyNoteColor): void {
  if (nextContent === content.value && nextColor === color.value) return
  emit('update-config', { widgetType: 'stickyNote', content: nextContent, color: nextColor }, !hasSnapshot)
  hasSnapshot = true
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
    :style="{ background: paper }"
    data-sticky-note-editor
  >
    <div
      v-if="detailState.colorPickerOpen"
      role="group"
      :aria-label="t('widget.stickyNote.color')"
      class="flex shrink-0 items-center justify-center gap-3 px-4 py-3"
      :style="{ background: toolbar, borderBottom: '1px solid var(--studio-divider)' }"
    >
      <button
        v-for="swatch in noteColorOptions"
        :key="swatch.value"
        type="button"
        :aria-label="t('widget.stickyNote.color.' + swatch.value)"
        :aria-pressed="color === swatch.value"
        :data-note-color="swatch.value"
        class="relative h-8 w-8 rounded-full transition-transform hover:scale-110"
        :style="{
          background: swatch.color,
          boxShadow: color === swatch.value
            ? `0 0 0 3px ${paper}, 0 0 0 5px ${swatch.color}`
            : '0 1px 3px rgba(0,0,0,0.2)',
        }"
        @click="update(content, swatch.value)"
      >
        <UiIcon name="confirm" :size="14" v-if="color === swatch.value" class="absolute inset-0 m-auto" :stroke="2" style="color: #172234" />
      </button>
    </div>

    <div class="relative min-h-0 flex-1 overflow-hidden">
      <textarea
        ref="textarea"
        class="studio-scrollbar absolute inset-0 h-full w-full resize-none border-0 p-4 leading-[28px] outline-none placeholder:text-[var(--text-muted)]"
        :aria-label="t('widget.stickyNote.content')"
        :placeholder="t('widget.stickyNote.empty')"
        :value="content"
        spellcheck="false"
        :style="{
          background: 'transparent',
          color: 'var(--text)',
          fontSize: '15px',
          caretColor: 'var(--studio-accent)',
          backgroundImage: 'repeating-linear-gradient(transparent, transparent 27px, var(--studio-divider) 27px, var(--studio-divider) 28px)',
          backgroundPositionY: '15px',
        }"
        @compositionstart="beginComposition"
        @compositionend="finishComposition"
        @input="onInput"
      />
    </div>

    <div
      class="flex shrink-0 items-center justify-between px-4 py-2"
      :style="{ background: toolbar, borderTop: '1px solid var(--studio-divider)' }"
    >
      <span class="text-[11px] tabular-nums" :style="{ color: 'var(--text-muted)' }">
        {{ t('widget.stickyNote.count', { length, limit: DESKTOP_LIMITS.maxStickyNoteCodePoints, lines: content.split('\n').length }) }}
      </span>
      <span class="text-[11px]" :style="{ color: 'var(--text-muted)' }">
        {{ t('widget.stickyNote.autoSave') }}
      </span>
    </div>
  </div>
</template>
