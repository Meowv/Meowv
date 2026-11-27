<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { clampStickyNoteContent, countCodePoints, DESKTOP_LIMITS, type DesktopItem, type StickyNoteColor } from '@/types/desktop'
import { useDesktopStore } from '../stores/desktop'
import { STICKY_NOTE_COLORS } from '../registry/widgetRegistry'

const props = defineProps<{
  item: DesktopItem
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const desktop = useDesktopStore()
const textarea = ref<HTMLTextAreaElement | null>(null)
const config = computed(() => props.item.widgetConfig?.widgetType === 'stickyNote' ? props.item.widgetConfig : undefined)
const content = computed(() => config.value?.content ?? '')
const color = computed(() => config.value?.color ?? 'blue')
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
    class="flex h-full min-h-0 flex-col gap-3 p-4 text-white"
    :style="{ backgroundColor: STICKY_NOTE_COLORS[color] + '29' }"
    data-sticky-note-editor
  >
    <div role="group" :aria-label="t('widget.stickyNote.color')" class="flex flex-wrap items-center gap-2">
      <button
        v-for="(swatch, name) in STICKY_NOTE_COLORS"
        :key="name"
        type="button"
        :aria-label="t('widget.stickyNote.color.' + name)"
        :aria-pressed="color === name"
        :data-note-color="name"
        class="h-8 w-8 rounded-full border-2 border-transparent aria-pressed:border-white"
        :style="{ backgroundColor: swatch }"
        @click="update(content, name)"
      />
    </div>
    <textarea
      ref="textarea"
      class="min-h-0 w-full flex-1 resize-none rounded-lg border border-white/15 bg-black/20 p-3 leading-7"
      :aria-label="t('widget.stickyNote.content')"
      :placeholder="t('widget.stickyNote.empty')"
      :value="content"
      @compositionstart="beginComposition"
      @compositionend="finishComposition"
      @input="onInput"
    />
    <p class="text-right text-xs text-white/70 tabular-nums">
      {{ t('widget.stickyNote.count', { length, limit: DESKTOP_LIMITS.maxStickyNoteCodePoints, lines: content.split('\n').length }) }}
    </p>
  </div>
</template>
