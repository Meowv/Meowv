<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue'
import { WIDGET_SIZE_MAP, type DesktopItem, type WidgetSize, type WidgetType } from '@/types/desktop'
import StudioModal from '@/shared/components/StudioModal.vue'
import DesktopWidgetTile from '../desktop/DesktopWidgetTile.vue'
import { getWidgetPixelSize, type GridMetrics } from '../engine/gridMetrics'
import { WIDGET_REGISTRY } from '../registry/widgetRegistry'
import WidgetRenderer from './WidgetRenderer.vue'

type WidgetSelection = { type: WidgetType; size: WidgetSize }

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
  language: string
  metrics: GridMetrics
  dragging: boolean
  lastAdded: WidgetSelection | null
}>()

const emit = defineEmits<{
  (event: 'add', selection: WidgetSelection, click: MouseEvent): void
  (event: 'grab', selection: WidgetSelection, pointer: PointerEvent): void
  (event: 'cancel'): void
}>()

const definitions = [...WIDGET_REGISTRY].sort((a, b) => a.order - b.order)
const query = ref('')
const selectedType = ref<WidgetType>()
const list = ref<HTMLElement | null>(null)
const previewPane = ref<HTMLElement | null>(null)
const previewWidth = ref(Infinity)
let resizeObserver: ResizeObserver | undefined
let grabbedButton: HTMLButtonElement | null = null
const added = ref<WidgetSelection | null>(null)
let addedTimer: ReturnType<typeof setTimeout> | undefined

const visible = computed(() => {
  const search = query.value.trim().toLocaleLowerCase()
  return definitions.filter(({ labelKey, keywords }) =>
    [props.t(labelKey), ...(keywords ?? [])].some((text) => text.toLocaleLowerCase().includes(search)),
  )
})
const selected = computed(() => visible.value.find(({ type }) => type === selectedType.value) ?? visible.value[0])
const previews = computed(() => {
  const definition = selected.value
  if (!definition) return []
  return definition.sizes.map((size) => {
    const { width, height } = getWidgetPixelSize(size, props.metrics)
    const { cols, rows } = WIDGET_SIZE_MAP[size]
    const item: DesktopItem = {
      id: `gallery-${definition.type}-${size}`,
      type: 'widget',
      title: '',
      widgetType: definition.type,
      widgetSize: size,
    }
    return { item, size, width, height, grid: `${cols} × ${rows}` }
  }).sort((a, b) => a.width * a.height - b.width * b.height)
})

const previewScale = computed(() => {
  const widest = Math.max(1, ...previews.value.map(({ width }) => width))
  return Math.min(1, previewWidth.value / widest)
})

onMounted(() => {
  if (!previewPane.value || typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(([entry]) => {
    if (entry && entry.contentRect.width > 0) previewWidth.value = entry.contentRect.width
  })
  resizeObserver.observe(previewPane.value)
})

watch(() => props.dragging, (active) => {
  if (!active) void nextTick(() => grabbedButton?.focus({ preventScroll: true }))
})

watch(() => props.lastAdded, (value) => {
  clearTimeout(addedTimer)
  added.value = value
  addedTimer = setTimeout(() => { added.value = null }, 900)
})
onBeforeUnmount(() => {
  clearTimeout(addedTimer)
  resizeObserver?.disconnect()
})

function chooseWithKeyboard(event: KeyboardEvent): void {
  if (event.isComposing || !['ArrowDown', 'ArrowUp'].includes(event.key) || !visible.value.length) return
  event.preventDefault()
  const inSearch = event.target instanceof HTMLInputElement
  const current = visible.value.findIndex(({ type }) => type === selected.value?.type)
  const row = inSearch ? Math.max(0, current) : (current + (event.key === 'ArrowDown' ? 1 : -1) + visible.value.length) % visible.value.length
  const type = visible.value[row]!.type
  selectedType.value = type
  list.value?.querySelector<HTMLElement>(`[data-widget-option="${type}"]`)?.focus()
}

function grab(selection: WidgetSelection, event: PointerEvent): void {
  if (event.isPrimary && event.button === 0 && event.currentTarget instanceof HTMLButtonElement) {
    grabbedButton = event.currentTarget
  }
  emit('grab', selection, event)
}

function sizeStyle({ width, height }: { width: number; height: number }): CSSProperties {
  return {
    '--tile-width': `${width}px`,
    '--tile-height': `${height}px`,
    '--tile-ratio': `${width} / ${height}`,
    '--tile-scale': previewScale.value,
    width: `${width * previewScale.value}px`,
  }
}

function addLabel(key: string, selection: WidgetSelection): string {
  const definition = definitions.find(({ type }) => type === selection.type)
  return props.t(key, { name: props.t(definition!.labelKey), size: props.t('widget.size.' + selection.size) })
}
</script>

<template>
  <StudioModal
    class="widget-gallery"
    :class="{ 'widget-gallery--dragging': dragging }"
    :inert="dragging"
    :title="t('desktop.addWidget')"
    :close-label="t('common.close')"
    max-width="min(88vw, 1440px)"
    max-height="86dvh"
    fullscreen-on-mobile
    @close="emit('cancel')"
  >
    <div class="gallery-body flex flex-col" data-widget-gallery>
      <div class="gallery-columns grid min-h-0 flex-1">
        <aside class="flex min-h-0 min-w-0 flex-col border-r border-white/10">
          <div class="relative shrink-0 p-2 sm:p-4">
            <svg class="gallery-search-icon pointer-events-none absolute text-white/45" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" stroke-linecap="round" />
            </svg>
            <input
              v-model="query"
              type="search"
              class="studio-input gallery-search text-[13px]"
              :aria-label="t('widget.gallery.search')"
              :placeholder="t('widget.gallery.search')"
              @keydown="chooseWithKeyboard"
            />
          </div>
          <div ref="list" class="desktop-scrollbar min-h-0 flex-1 overflow-y-auto px-2 pb-2 sm:px-3" @keydown="chooseWithKeyboard">
            <div role="listbox" :aria-label="t('desktop.addWidget')">
              <button
                v-for="definition in visible"
                :key="definition.type"
                type="button"
                role="option"
                :aria-selected="definition.type === selected?.type"
                :tabindex="definition.type === selected?.type ? 0 : -1"
                :data-widget-option="definition.type"
                class="gallery-option flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left text-xs text-white/70 hover:bg-white/[0.08] hover:text-white focus-visible:outline-2 focus-visible:outline-white/65 sm:gap-3 sm:px-3 sm:text-[13px]"
                :class="{ 'bg-white/[0.12] text-white': definition.type === selected?.type }"
                @click="selectedType = definition.type"
              >
                <span class="shrink-0 text-base" aria-hidden="true">{{ definition.icon }}</span>
                <span class="min-w-0 break-words">{{ t(definition.labelKey) }}</span>
              </button>
            </div>
          </div>
        </aside>

        <section ref="previewPane" class="desktop-scrollbar min-h-0 min-w-0 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-7 sm:py-6" data-gallery-previews>
          <div v-if="selected" :key="selected.type" class="gallery-section">
            <h2 class="mb-4 text-lg font-semibold text-white sm:mb-6 sm:text-xl">{{ t(selected.labelKey) }}</h2>
            <div class="flex flex-wrap items-end justify-center gap-x-6 gap-y-7 pb-3 sm:gap-x-8">
              <div
                v-for="entry in previews"
                :key="entry.size"
                class="gallery-preview flex min-w-0 flex-col items-center gap-2"
                :style="sizeStyle(entry)"
                :data-preview-size="entry.size"
              >
                <div class="gallery-preview-tile relative w-full">
                  <DesktopWidgetTile :item="entry.item" preview class="gallery-tile-content absolute top-0 left-0 origin-top-left" aria-hidden="true" inert>
                    <WidgetRenderer :item="entry.item" :language="language" :t="t" preview />
                  </DesktopWidgetTile>
                  <button
                    type="button"
                    class="gallery-add absolute inset-0 z-10 flex touch-pan-y items-start justify-end rounded-[var(--radius-widget)] p-2 focus-visible:outline-2 focus-visible:outline-white/75"
                    :aria-label="addLabel('widget.gallery.add', { type: selected.type, size: entry.size })"
                    @pointerdown="grab({ type: selected.type, size: entry.size }, $event)"
                    @click="emit('add', { type: selected.type, size: entry.size }, $event)"
                  >
                    <span
                      class="gallery-add-glyph grid h-7 w-7 place-items-center rounded-full border border-white/20 bg-black/60 text-base text-white"
                      :class="{ 'gallery-add-glyph--added': added?.type === selected.type && added.size === entry.size }"
                      aria-hidden="true"
                    >{{ added?.type === selected.type && added.size === entry.size ? '✓' : '+' }}</span>
                  </button>
                </div>
                <div class="text-center">
                  <p class="text-[13px] font-medium text-white/85">{{ t('widget.size.' + entry.size) }}</p>
                  <p class="text-[11px] tabular-nums text-white/45">{{ entry.grid }}</p>
                </div>
              </div>
            </div>
          </div>
          <p v-else class="mt-6 text-center text-sm text-white/60">{{ t('widget.gallery.noResults') }}</p>
        </section>
      </div>

      <footer class="flex shrink-0 items-center justify-between gap-3 border-t border-white/10 px-3 py-3 sm:px-5">
        <p class="text-xs text-white/65">{{ t('widget.gallery.hint') }}</p>
        <p class="sr-only" role="status">{{ added ? addLabel('widget.gallery.added', added) : '' }}</p>
        <button type="button" class="studio-primary-button shrink-0" @click="emit('cancel')">
          {{ t('widget.gallery.done') }}
        </button>
      </footer>
    </div>
  </StudioModal>
</template>

<style scoped>
.widget-gallery { transition: opacity var(--duration-normal) var(--ease-out); }
.widget-gallery--dragging, .widget-gallery-leave-to { opacity: 0; }
.widget-gallery--dragging, .widget-gallery-leave-active { pointer-events: none; }
.gallery-body { height: calc(100dvh - 3rem); }
.gallery-columns { grid-template-columns: clamp(7.25rem, 34%, 15rem) minmax(0, 1fr); }
.gallery-search-icon { top: 50%; left: 1rem; transform: translateY(-50%); }
.gallery-search { padding-inline: 1.8rem 0.45rem; }
.gallery-option { transition: background-color var(--duration-fast), color var(--duration-fast); }
.gallery-section { animation: studio-fade-in var(--duration-normal) var(--ease-out); }
.gallery-preview { max-width: 100%; }
.gallery-preview-tile { aspect-ratio: var(--tile-ratio); }
.gallery-tile-content {
  width: var(--tile-width);
  height: var(--tile-height);
  transform: scale(var(--tile-scale));
}
.gallery-add { cursor: grab; transition: scale var(--duration-fast); }
.gallery-add:active { cursor: grabbing; scale: 0.985; }
.gallery-add-glyph { opacity: 0; transition: opacity var(--duration-fast); }
.gallery-add:hover .gallery-add-glyph,
.gallery-add:focus-visible .gallery-add-glyph,
.gallery-add-glyph--added { opacity: 1; }
.gallery-add-glyph--added { color: #72d565; }

@media (min-width: 640px) {
  .gallery-body { height: calc(86dvh - 3rem - 2px); }
  .gallery-search-icon { left: 1.65rem; }
  .gallery-search { padding-inline-start: 2.1rem; }
}
@media (min-width: 768px) {
  .gallery-body { height: calc(86dvh - 3.5rem - 2px); }
}
@media (hover: none) {
  .gallery-add-glyph { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .widget-gallery, .gallery-option, .gallery-add, .gallery-add-glyph { transition: none; }
  .gallery-section { animation: none; }
}
</style>
