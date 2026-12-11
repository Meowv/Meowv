<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue'
import type { DesktopItem, WidgetSize } from '@/domain/desktop'
import { type WidgetType } from '@/domain/widget'
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue'
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue'
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar'
import { AppIcon, UiIcon } from '@/shared/icons'
import { WIDGET_REGISTRY, widgetSizeLabel } from '../registry'
import type { WidgetPreset, WidgetSelection } from '../contract'

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
  pixelSize: (size: WidgetSize) => { width: number; height: number }
  dragging: boolean
  lastAdded: WidgetSelection | null
}>()

const emit = defineEmits<{
  (event: 'choose-note', selection: WidgetSelection): void
  (event: 'add', selection: WidgetSelection, click: MouseEvent): void
  (event: 'grab', selection: WidgetSelection, pointer: PointerEvent): void
}>()

const definitions = WIDGET_REGISTRY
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
  return definitions.filter((definition) =>
    !definition.gallery?.group && definitions.some(({ type, gallery, meta }) =>
      (gallery?.group ?? type) === definition.type &&
      [props.t(meta.labelKey), ...meta.keywords].some((text) => text.toLocaleLowerCase().includes(search)),
    ),
  )
})
const selected = computed(() => visible.value.find(({ type }) => type === selectedType.value) ?? visible.value[0])
const previews = computed(() => {
  if (!selected.value) return []
  const group = selected.value.type
  const entries = definitions
    .filter(({ type, gallery }) => (gallery?.group ?? type) === group)
    .flatMap(({ type, meta, layout, gallery }) => {
      const sizes: ReadonlyArray<Pick<WidgetPreset, 'size'> & Partial<WidgetPreset>> =
        gallery?.presets ?? (gallery?.sizes ?? layout.sizes).map((size) => ({ size }))
      return sizes.map(({ id, size, labelKey, config }) => {
        const { width, height } = props.pixelSize(size)
        const item: DesktopItem = {
          id: `gallery-${type}-${id ?? size}`,
          type: 'widget',
          title: '',
          widgetType: type,
          widgetSize: size,
          widgetConfig: config,
        }
        const selection: WidgetSelection = id ? { type, size, presetId: id, config } : { type, size }
        return { item, selection, size, width, height, labelKey, widgetLabelKey: meta.labelKey }
      })
    })
  return selected.value.type === 'stickyNote' || selected.value.gallery?.sizes ? entries : entries.sort((a, b) => a.width * a.height - b.width * b.height)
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
  const labelKey = definition?.gallery?.presets?.find(({ id }) => id === selection.presetId)?.labelKey
  const size = widgetSizeLabel(selection.size)
  return props.t(key, {
    name: props.t(definition!.meta.labelKey),
    size: labelKey ? `${size} · ${props.t(labelKey)}` : size,
  })
}

function isAdded(selection: WidgetSelection): boolean {
  return added.value?.type === selection.type && added.value.size === selection.size &&
    added.value.presetId === selection.presetId
}
</script>

<template>
  <div class="desktop-split" data-widget-gallery>
      <div class="desktop-split-columns gallery-columns">
        <aside class="desktop-sidebar">
          <DesktopSearch
            v-model="query"
            :label="t('widget.gallery.search')"
            :clear-label="t('common.clearSearch')"
            @keydown="chooseWithKeyboard"
          />
          <div
            ref="list"
            v-reveal-scrollbar class="desktop-nav desktop-app-scroll"
            role="listbox"
            :aria-label="t('desktop.widgets')"
            @keydown="chooseWithKeyboard"
          >
            <DesktopSidebarItem
              v-for="definition in visible"
              :key="definition.type"
              option
              :selected="definition.type === selected?.type"
              :tabindex="definition.type === selected?.type ? 0 : -1"
              :data-widget-option="definition.type"
              @click="selectedType = definition.type"
            >
              <AppIcon :name="definition.meta.icon" :size="24" />
              <span class="min-w-0 break-words">{{ t(definition.meta.labelKey) }}</span>
            </DesktopSidebarItem>
          </div>
        </aside>

        <section v-reveal-scrollbar ref="previewPane" class="desktop-app-scroll min-w-0 overflow-x-hidden" data-gallery-previews>
          <div v-if="selected" :key="selected.type" class="desktop-content-enter">
            <h2 class="desktop-content-title mb-6">{{ t(selected.meta.labelKey) }}</h2>
            <div class="flex flex-wrap items-end justify-center gap-x-6 gap-y-8 pb-3">
              <div
                v-for="entry in previews"
                :key="entry.item.id"
                class="gallery-preview flex min-w-0 flex-col items-center gap-3"
                :style="sizeStyle(entry)"
                :data-preview-size="entry.size"
                :data-preview-type="entry.selection.type"
                :data-preview-preset="entry.selection.presetId"
              >
                <div class="gallery-preview-tile relative w-full">
                  <slot name="preview" :item="entry.item" />
                  <button
                    type="button"
                    class="gallery-add absolute inset-0 z-10 flex touch-pan-y items-start justify-end rounded-[var(--radius-widget)] p-2"
                    :aria-label="addLabel('widget.gallery.add', entry.selection)"
                    @pointerdown="grab(entry.selection, $event)"
                    @click="emit('add', entry.selection, $event)"
                  >
                    <span
                      class="gallery-add-glyph grid size-8 place-items-center rounded-full bg-[var(--meowv-os-raised)] text-[var(--text)]"
                      :class="{ 'gallery-add-glyph--added': isAdded(entry.selection) }"
                      aria-hidden="true"
                    >
                      <UiIcon
                        :name="isAdded(entry.selection) ? 'confirm' : 'add'"
                        :size="14"
                        :stroke="2.4"
                      />
                    </span>
                  </button>
                </div>
                <p class="desktop-caption text-center font-medium tabular-nums">{{ selected.gallery?.sizes ? `${t(entry.widgetLabelKey)} · ` : '' }}{{ widgetSizeLabel(entry.size) }}{{ entry.labelKey ? ` · ${t(entry.labelKey)}` : '' }}</p>
                <button v-if="entry.selection.type === 'stickyNote' && entry.selection.config === undefined" type="button"
                  class="desktop-caption hover:underline" @click="emit('choose-note', entry.selection)">
                  {{ t('notes.choose') }}
                </button>
              </div>
            </div>
          </div>
          <p v-else class="desktop-caption mt-6 text-center">{{ t('widget.gallery.noResults') }}</p>
        </section>
      </div>

      <p class="sr-only" role="status">{{ added ? addLabel('widget.gallery.added', added) : '' }}</p>
  </div>
</template>

<style scoped>
@container (max-width: 480px) {
  .gallery-columns { grid-template-columns: minmax(112px, 36%) minmax(0, 1fr); }
  .gallery-columns .desktop-nav-item { font-size: 12px; padding-inline: 4px; gap: 4px; }
  .gallery-columns .desktop-content-title { font-size: 17px; }
}
.gallery-preview { max-width: 100%; }
.gallery-preview-tile { aspect-ratio: var(--tile-ratio); }
.gallery-preview-tile :deep(.gallery-tile-content) {
  width: var(--tile-width);
  height: var(--tile-height);
  position: absolute;
  transform: scale(var(--tile-scale));
}
.gallery-add { cursor: grab; }
.gallery-preview[data-preview-type='radio'], .gallery-preview[data-preview-type='music'] { padding-top:36px; }
.gallery-preview[data-preview-type='radio'] .gallery-add-glyph, .gallery-preview[data-preview-type='music'] .gallery-add-glyph { translate:12px -42px; }
.gallery-add:active { cursor: grabbing; }
.gallery-add-glyph { transition: background var(--duration-fast), scale 100ms, color 180ms; }
.gallery-preview[data-preview-type='clock'] .gallery-add-glyph { translate: 8px -20px; }
.gallery-preview[data-preview-preset='calendar-mini'] .gallery-add-glyph { translate: 10px -8px; }
.gallery-add:hover .gallery-add-glyph { background: color-mix(in srgb, var(--meowv-os-accent) 24%, var(--meowv-os-raised)); }
.gallery-add:active .gallery-add-glyph { scale: 0.94; }
.gallery-add-glyph--added { color: var(--meowv-os-accent); }
</style>
