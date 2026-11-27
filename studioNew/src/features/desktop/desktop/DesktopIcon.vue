<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { fallbackColor, folderPreviewNodes, initialOf, resolveIcon } from '../utils/icon'
import { faviconKey, resolveFaviconUrl } from '../utils/faviconCache'
import { desktopItemTitle } from '../utils/itemTitle'
import { useSettingsStore } from '../stores/settings'

/**
 * One desktop icon: tile, optional folder thumbnail, and label.
 *
 * Visual values are transcribed from the original (`Desktop.tsx:248-359`, `tokens.md` §4):
 * 56/60px tile, 18px radius, `bg-white/[0.08]` for the no-artwork card, a 3×3 preview grid for
 * folders, and an 11px label with a drop shadow.
 *
 * The component is presentational. All drag state arrives as props so the drag engine stays the
 * only owner of gesture state.
 */

const props = withDefaults(
  defineProps<{
    item: DesktopItem
    /** Dock icons are sized by the dock's adaptive layout instead of the stylesheet. */
    isDock?: boolean
    /** Explicit edge length in px; 0/undefined means use the class-based size. */
    iconSize?: number
    /** The item currently being dragged; rendered at reduced opacity in place. */
    isDragging?: boolean
    /** The item is the accepted drop target. */
    isDropTarget?: boolean
    /** The item is a folder armed by long hover; drop will merge into it. */
    isMergeArmed?: boolean
    /** Backend favicon proxy prefix; empty until the provider phase installs it. */
    faviconBaseUrl?: string
  }>(),
  { isDock: false, iconSize: 0, isDragging: false, isDropTarget: false, isMergeArmed: false, faviconBaseUrl: '' },
)

const emit = defineEmits<{
  (event: 'activate', item: DesktopItem): void
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
}>()

const settings = useSettingsStore()
const label = computed(() => desktopItemTitle(props.item, settings.t))
const imageFailed = ref(false)
const cachedIconSrc = ref<string | null>(null)
let objectUrl: string | null = null
const icon = computed(() => resolveIcon(props.item, props.faviconBaseUrl))

// IndexedDB is an optimisation, never a dependency: if it or the proxy fails, the <img> keeps the
// original proxy URL and the existing onError handler falls back to a letter tile.
watch(
  () => icon.value.src,
  async (src) => {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrl = null
    cachedIconSrc.value = null
    if (!src || !props.faviconBaseUrl || !props.item.url) return
    try {
      const next = await resolveFaviconUrl(src, faviconKey(props.item.url))
      if (icon.value.src !== src) {
        URL.revokeObjectURL(next)
        return
      }
      objectUrl = next
      cachedIconSrc.value = next
    } catch {
      // Keep the direct URL.
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (objectUrl) URL.revokeObjectURL(objectUrl)
})

const imageSrc = computed(() => cachedIconSrc.value ?? icon.value.src)

const isFolder = computed(() => props.item.type === 'folder')
const showImage = computed(() => icon.value.kind === 'image' && !imageFailed.value)
const previewNodes = computed(() => (isFolder.value && props.item.children ? folderPreviewNodes(props.item.children) : []))

/** Dock icons get an inline size and a radius proportional to it (original: size × 0.3). */
const tileStyle = computed(() => {
  if (!props.isDock || !props.iconSize) return undefined
  return { width: `${props.iconSize}px`, height: `${props.iconSize}px`, borderRadius: `${Math.round(props.iconSize * 0.3)}px` }
})

const tileClasses = computed(() => [
  props.isDock && props.iconSize ? '' : 'w-[56px] h-[56px] md:w-[60px] md:h-[60px] rounded-[18px]',
  'relative flex items-center justify-center overflow-hidden transition-[transform,box-shadow,background-color] duration-200 isolate',
  // Items with artwork stay transparent; items without it get the glass card so the label is legible.
  showImage.value || icon.value.kind === 'glyph'
    ? ''
    : 'bg-white/[0.08] border border-white/15 shadow-lg',
  isFolder.value ? 'backdrop-blur-2xl border border-white/[0.15]' : '',
  props.isDropTarget ? 'scale-125 bg-white/30 border-white/50 shadow-[0_0_30px_rgba(255,255,255,0.3)]' : '',
  props.isDragging ? 'opacity-30' : '',
].filter(Boolean))

function activate(): void {
  emit('activate', props.item)
}

function onContextMenu(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
  emit('context', { item: props.item, x: event.clientX, y: event.clientY })
}
</script>

<template>
  <button
    type="button"
    class="group flex w-[80px] cursor-pointer touch-none flex-col items-center border-0 bg-transparent p-0 text-center focus:outline-none"
    :data-item-id="item.id"
    :data-dragging="isDragging ? 'true' : undefined"
    :aria-label="label"
    :title="label"
    @click="activate"
    @contextmenu="onContextMenu"
    @dragstart.prevent
  >
    <span :class="tileClasses" :style="tileStyle">
      <!-- Folder thumbnail: up to nine leaf icons in a 3×3 grid. -->
      <span v-if="isFolder" class="grid h-full w-full grid-cols-3 grid-rows-3 gap-1 p-2.5">
        <span
          v-for="(node, index) in previewNodes"
          :key="`${node.title}-${index}`"
          class="flex items-center justify-center overflow-hidden rounded-[3px] bg-white/[0.04] text-[9px] leading-none"
        >
          <img
            v-if="node.icon && /^https?:\/\//i.test(node.icon)"
            :src="node.icon"
            alt=""
            class="h-[88%] w-[88%] object-contain"
            loading="lazy"
            decoding="async"
            draggable="false"
          />
          <span v-else-if="node.icon" class="text-[9px]">{{ node.icon }}</span>
          <span v-else class="text-[9px] font-semibold" :style="{ color: fallbackColor(node.url || node.title) }">
            {{ initialOf(node.title || node.url || '?') }}
          </span>
        </span>
        <span
          v-for="empty in Math.max(0, 9 - previewNodes.length)"
          :key="`empty-${empty}`"
          class="rounded-[3px] bg-white/[0.04]"
        />
      </span>

      <!-- Non-square artwork keeps its aspect ratio, matching the original's 78% contain box. -->
      <img
        v-else-if="showImage"
        :src="imageSrc"
        alt=""
        class="h-[78%] w-[78%] object-contain"
        loading="lazy"
        decoding="async"
        draggable="false"
        @error="imageFailed = true"
      />

      <span
        v-else-if="icon.kind === 'glyph'"
        class="flex h-full w-full items-center justify-center text-[26px] leading-none"
      >
        {{ icon.text }}
      </span>

      <span
        v-else
        class="flex h-full w-full items-center justify-center text-[22px] font-semibold text-white"
        :style="{ backgroundColor: icon.color }"
      >
        {{ icon.text }}
      </span>

      <!-- Long-hover merge affordance: a ring plus a plus badge, the same cue the original used. -->
      <span
        v-if="isMergeArmed"
        class="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] bg-white/25"
      >
        <span class="text-[22px] font-light text-white/90">+</span>
      </span>
    </span>

    <span class="mt-1 w-full truncate text-[11px] font-medium tracking-wide text-white drop-shadow-md">
      {{ item.title || 'Untitled' }}
    </span>
  </button>
</template>
