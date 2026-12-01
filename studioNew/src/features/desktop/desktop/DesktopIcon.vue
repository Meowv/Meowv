<script setup lang="ts">
import { computed } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { fallbackColor, folderPreviewNodes, initialOf } from '../utils/icon'
import { useSiteIcon } from '@/features/providers/useSiteIcon'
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
    /** The item currently being dragged; rendered at reduced opacity in place. */
    isDragging?: boolean
    /** The item is the accepted drop target. */
    isDropTarget?: boolean
    /** The item is a folder armed by long hover; drop will merge into it. */
    isMergeArmed?: boolean
    /** Shared favicon proxy prefix for website icons. */
    faviconBaseUrl?: string
    /** Drag overlay: keep the resting size so the preview matches the source icon. */
    preview?: boolean
  }>(),
  {
    isDragging: false, isDropTarget: false,
    isMergeArmed: false, faviconBaseUrl: '', preview: false,
  },
)

const emit = defineEmits<{
  (event: 'activate', item: DesktopItem): void
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
}>()

const settings = useSettingsStore()
const label = computed(() => desktopItemTitle(props.item, settings.t))
const { icon, imageSrc, onImageError } = useSiteIcon(
  () => props.item,
  () => props.faviconBaseUrl,
)

const isFolder = computed(() => props.item.type === 'folder')
const showImage = computed(() => Boolean(imageSrc.value))
const previewNodes = computed(() => (isFolder.value && props.item.children ? folderPreviewNodes(props.item.children) : []))

const tileClasses = computed(() => [
  'w-[56px] h-[56px] md:w-[60px] md:h-[60px] rounded-[var(--radius-icon)]',
  'relative flex items-center justify-center overflow-hidden transition-[transform,scale,box-shadow,background-color] duration-200 ease-out isolate will-change-transform',
  // Items with artwork stay transparent; items without it get the glass card so the label is legible.
  showImage.value || icon.value.kind === 'glyph'
    ? ''
    : 'bg-white/[0.08] border border-white/15 shadow-lg',
  isFolder.value ? 'backdrop-blur-2xl border border-white/[0.15]' : '',
  props.isDropTarget && !props.isDragging
    ? 'ring-1 ring-white/35'
    : '',
  props.isDropTarget || props.isDragging || props.preview ? '' : 'group-hover:scale-110 group-active:scale-95',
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
    class="group flex w-[80px] cursor-pointer touch-none flex-col items-center rounded-xl border-0 bg-transparent p-0 text-center transition-opacity duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
    :data-item-id="item.id"
    :data-dragging="isDragging ? 'true' : undefined"
    :class="isDragging ? 'opacity-30' : ''"
    :aria-grabbed="isDragging"
    :aria-label="label"
    :title="label"
    @click="activate"
    @contextmenu="onContextMenu"
    @dragstart.prevent
  >
    <span :class="tileClasses">
      <!-- Folder thumbnail: up to nine leaf icons in a 3×3 grid. -->
      <span v-if="isFolder" class="grid h-full w-full grid-cols-3 grid-rows-3 gap-1 p-2.5">
        <template v-if="previewNodes.length > 0">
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
        </template>
        <span v-else class="col-span-3 row-span-3 flex items-center justify-center opacity-30">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
          </svg>
        </span>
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
        @error="onImageError"
      />

      <span
        v-else-if="icon.kind === 'glyph'"
        class="flex h-full w-full items-center justify-center text-3xl leading-none md:text-4xl"
      >
        {{ icon.text }}
      </span>

      <span
        v-else
        class="flex h-full w-full items-center justify-center text-2xl font-bold leading-none text-white drop-shadow-sm md:text-3xl"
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

    <span
      class="pointer-events-none mt-1 w-full truncate px-0.5 text-center text-[11px] font-medium tracking-wide text-white drop-shadow-md transition-colors duration-150"
    >
      {{ item.title || 'Untitled' }}
    </span>
  </button>
</template>
