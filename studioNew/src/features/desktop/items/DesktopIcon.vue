<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { DesktopItem } from '@/domain/desktop'
import { FOLDER_PREVIEW_GRID, WIDGET_SPAN_CLASS } from '@/domain/desktop'
import { clearPointerFocus, markPointerFocus } from '@/shared/windows/popupFocus'
import { isAllowedLinkUrl } from '@/shared/urlPolicy'
import { walk } from '../engine/layoutEngine'
import { getFolderCoverLayout } from '../engine/folderCoverLayout'
import { useSiteIcon } from '@/shared/site-icons/useSiteIcon'
import { desktopItemTitle } from './itemTitle'
import { usePreferencesStore } from '@/features/preferences'
import DesktopFolderPreviewIcon from './DesktopFolderPreviewIcon.vue'
import DesktopRenameInput from './DesktopRenameInput.vue'
import { StudioIcon } from '@/shared/icons'

/**
 * 单个桌面图标：磁贴、可选文件夹缩略图和标题。
 *
 * 视觉参数转录自原实现（`Desktop.tsx:248-359`、`tokens.md` §4）：56/60px 磁贴、
 * 18px 圆角、无图案时用 `bg-white/[0.08]`、文件夹 3×3 预览网格、11px 带阴影标题。
 * 组件只负责呈现；所有拖拽状态由 props 传入，手势状态仅由拖拽引擎持有。
 */

const props = withDefaults(
  defineProps<{
    item: DesktopItem
    /** 当前被拖拽的项；原位以较低透明度呈现。 */
    isDragging?: boolean
    /** 高亮键盘拖拽的放置目标。 */
    isDropTarget?: boolean
    /** 在拖拽浮层上提示松手即可合并。 */
    isMergeArmed?: boolean
    isFolderDropTarget?: boolean
    hideLabel?: boolean
    renaming?: boolean
    /** 网站图标共用的 favicon 代理前缀。 */
    faviconBaseUrl?: string
    /** 拖拽浮层：保持静止尺寸，使预览与源图标一致。 */
    preview?: boolean
    suppressPreviewClick?: () => boolean
  }>(),
  {
    isDragging: false, isDropTarget: false,
    isMergeArmed: false, faviconBaseUrl: '', preview: false,
  },
)

const emit = defineEmits<{
  (event: 'activate', item: DesktopItem, trigger: HTMLElement, pointer: boolean): void
  (event: 'rename', title: string | null, restoreFocus: boolean): void
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
}>()

const settings = usePreferencesStore()
const label = computed(() => desktopItemTitle(props.item, settings.t) || settings.t('common.untitled'))
const { icon, imageSrc, onImageError } = useSiteIcon(
  () => props.item,
  () => props.faviconBaseUrl,
)

const isFolder = computed(() => props.item.type === 'folder')
/** 文件夹设置了尺寸时按 widget 栅格占位并铺满外框；未设置即 1×1 普通图标。 */
const sizedFolder = computed(() => isFolder.value && props.item.widgetSize !== undefined)
const folderSpanClass = computed(() =>
  sizedFolder.value ? WIDGET_SPAN_CLASS[props.item.widgetSize!] : '',
)
const showImage = computed(() => Boolean(imageSrc.value))
const previewLinks = computed(() => isFolder.value && props.item.children
  ? Array.from(walk(props.item.children)).filter(item => item.type === 'link' && isAllowedLinkUrl(item.url))
  : [])
const fallbackPreviewGrid = computed(() => {
  const count = previewLinks.value.length
  const size = props.item.widgetSize
  if (size && count !== 4) return FOLDER_PREVIEW_GRID[size] ?? { cols: 3, rows: 3 }
  const side = count < 4 ? 1 : count < 9 ? 2 : 3
  return { cols: side, rows: side }
})
const coverSize = ref({ width: 0, height: 0 })
const coverLayout = computed(() => {
  const { width, height } = coverSize.value
  if (!sizedFolder.value || !width || !height) return null
  return getFolderCoverLayout(width, height, previewLinks.value.length)
})
const previewLimit = computed(() => coverLayout.value?.count ?? fallbackPreviewGrid.value.cols * fallbackPreviewGrid.value.rows)
const previewNodes = computed(() => previewLinks.value.slice(0, previewLimit.value))
const previewGridStyle = computed(() => {
  const layout = coverLayout.value
  if (layout) return {
    '--folder-cols': layout.cols, '--folder-rows': layout.rows,
    '--folder-gap': `${layout.gap}px`, '--folder-inset': `${layout.padding}px`,
    '--folder-thumbnail': `${layout.size}px`,
  }
  const { cols, rows } = fallbackPreviewGrid.value
  if (!sizedFolder.value) return { '--folder-cols': cols, '--folder-rows': rows }
  const count = Math.max(1, previewNodes.value.length)
  return { '--folder-cols': Math.min(cols, count), '--folder-rows': Math.ceil(count / cols) }
})
const folderGrid = ref<HTMLElement | null>(null)
const loadPreviewIcons = ref(false)
const emptyPreviewSlots = computed(() => {
  const count = previewNodes.value.length
  if (sizedFolder.value || count < 2) return 0
  return previewLimit.value - (loadPreviewIcons.value ? count : 0)
})

watch(folderGrid, (grid, _, onCleanup) => {
  if (!grid) return
  const measure = () => {
    coverSize.value = { width: grid.clientWidth, height: grid.clientHeight }
  }
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(measure)
    observer.observe(grid, { box: 'border-box' })
    onCleanup(() => observer.disconnect())
  }
  if (loadPreviewIcons.value) return
  if (typeof IntersectionObserver === 'undefined') {
    loadPreviewIcons.value = true
    return
  }
  // 页面轨道会同时挂载多页，封面进入视口再加载站点图标。
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return
    loadPreviewIcons.value = true
    observer.disconnect()
  })
  observer.observe(grid)
  onCleanup(() => observer.disconnect())
})

const tileClasses = computed(() => [
  sizedFolder.value
    ? 'h-full min-h-0 w-full flex-1 rounded-[var(--radius-widget)]'
    : 'w-[56px] h-[56px] md:w-[60px] md:h-[60px] rounded-[var(--radius-icon)]',
  'relative flex items-center justify-center overflow-hidden transition-[transform,scale,box-shadow,background-color] duration-200 ease-out isolate will-change-transform',
  isFolder.value ? 'folder-icon-tile' : '',
  props.isFolderDropTarget ? 'folder-icon-drop-target' : '',
  props.isDropTarget && !props.isDragging
    ? 'bg-white/10'
    : '',
  isFolder.value || props.isDropTarget || props.isDragging || props.preview || props.renaming ? '' : 'group-hover:scale-110 group-active:scale-95',
].filter(Boolean))

function activate(event: MouseEvent): void {
  if (event.currentTarget instanceof HTMLElement) emit('activate', props.item, event.currentTarget, event.detail > 0)
}

function onContextMenu(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
  emit('context', { item: props.item, x: event.clientX, y: event.clientY })
}

function onPreviewClick(event: MouseEvent): void {
  if (event.detail > 0 && props.suppressPreviewClick?.()) event.preventDefault()
}
</script>

<template>
  <div
    class="relative min-w-0"
    :data-folder-icon-root="isFolder || undefined"
    :class="sizedFolder ? [folderSpanClass, 'desktop-folder-sized'] : 'w-20 max-w-full self-start justify-self-center'"
  >
    <button
      type="button"
      class="group flex w-full cursor-pointer flex-col items-center rounded-xl border-0 bg-transparent p-0 text-center transition-opacity duration-150 focus:outline-none"
      :data-item-id="item.id"
      :data-folder-drop-target="isFolderDropTarget || undefined"
      :data-icon-still="preview || renaming || isDragging || undefined"
      :data-dragging="isDragging ? 'true' : undefined"
      :class="{ 'opacity-30': isDragging, 'pointer-events-none': renaming, 'focus-visible:bg-white/10': !isFolder }"
      :tabindex="renaming ? -1 : undefined"
      :aria-grabbed="isDragging"
      :aria-label="label"
      :title="label"
      @click="activate"
      @blur="clearPointerFocus"
      @keydown="clearPointerFocus"
      @pointerdown="markPointerFocus"
      @contextmenu="onContextMenu"
      @dragstart.prevent
    >
      <span :class="tileClasses" data-icon-tile>
        <template v-if="isFolder">
          <svg v-if="!previewLinks.length" data-empty-folder-glyph aria-hidden="true" viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="text-white/65">
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
          </svg>
        </template>

        <!-- 非方形图案保持比例，与原实现的 78% contain 区域一致。 -->
        <img
          v-else-if="showImage"
          :src="imageSrc"
          alt=""
          class="h-[72%] w-[72%] object-contain drop-shadow-sm"
          loading="lazy"
          decoding="async"
          draggable="false"
          @error="onImageError"
        />

        <StudioIcon
          v-else-if="icon.kind === 'icon'"
          :name="icon.icon ?? 'app-default'"
          size="100%"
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
          :style="{ backgroundColor: item.type === 'link' ? undefined : icon.color }"
        >
          {{ icon.text }}
        </span>

        <span
          v-if="isMergeArmed"
          data-drag-merge-ready
          class="pointer-events-none absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-emerald-700 text-sm font-semibold leading-none text-white shadow-md"
        >
          +
        </span>
      </span>

      <span
        v-if="!hideLabel"
        class="desktop-icon-label pointer-events-none mt-1 h-4 w-full truncate px-0.5 text-center text-[11px] leading-4 font-semibold text-white transition-colors duration-150"
      >
        {{ renaming ? '' : label }}
      </span>
    </button>
    <span
      v-if="isFolder && previewLinks.length"
      ref="folderGrid"
      class="folder-icon-grid pointer-events-none"
      :class="[
        sizedFolder ? 'folder-icon-grid--compact' : { 'folder-icon-grid--single': previewNodes.length === 1 },
        hideLabel ? 'folder-icon-grid--no-label' : '',
        isDragging ? 'opacity-30' : '',
      ]"
      :style="previewGridStyle"
      :aria-hidden="preview || undefined"
      :inert="renaming || undefined"
    >
      <component
        :is="preview ? 'span' : 'a'"
        v-for="node in loadPreviewIcons ? previewNodes : []"
        :key="node.id"
        v-bind="preview ? {} : {
          href: node.url,
          target: settings.linkOpenMode === 'new-tab' ? '_blank' : undefined,
          rel: 'noopener noreferrer',
          title: node.title || node.url,
          draggable: false,
        }"
        class="folder-cover-link grid min-h-0 min-w-0 rounded-[8px]"
        :class="{ 'pointer-events-auto': !preview }"
        :aria-label="node.title || node.url"
        @click.stop="onPreviewClick"
        @contextmenu="onContextMenu"
        @dragstart.prevent
      >
        <DesktopFolderPreviewIcon :item="node" :favicon-base-url="faviconBaseUrl" :compact="sizedFolder" />
      </component>
      <span
        v-for="slot in emptyPreviewSlots"
        :key="`empty-${slot}`"
        class="rounded-[3px] bg-white/[0.04]"
        aria-hidden="true"
      />
    </span>
    <DesktopRenameInput
      v-if="renaming"
      :title="item.title"
      :label="settings.t('desktop.rename')"
      class="absolute bottom-0 left-1/2 z-10 h-4 w-full -translate-x-1/2 px-0.5 text-center text-[11px] leading-4 font-medium tracking-wide"
      @finish="(title, restoreFocus) => emit('rename', title, restoreFocus)"
    />
  </div>
</template>

<style scoped>
[data-pointer-focus]:focus-visible {
  box-shadow: none;
}

.folder-icon-tile {
  background: rgb(255 255 255 / 10%);
  backdrop-filter: blur(var(--glass-blur));
}

.group:focus-visible .folder-icon-tile {
  background-color: rgb(255 255 255 / 16%);
}

.group:not([data-icon-still]):hover .folder-icon-tile {
  background-color: rgb(255 255 255 / 15%);
  scale: 1.04;
}

.group[data-folder-drop-target] .folder-icon-tile.folder-icon-drop-target {
  background-color: rgb(255 255 255 / 22%);
  scale: 1.09;
}

.folder-icon-grid {
  display: grid;
  position: absolute;
  top: 0;
  left: 50%;
  width: 56px;
  height: 56px;
  transform: translateX(-50%);
  grid-template: repeat(var(--folder-rows, 3), minmax(0, 1fr)) / repeat(var(--folder-cols, 3), minmax(0, 1fr));
  gap: clamp(2px, 0.35vw, 5px);
  padding: clamp(4px, 0.7vw, 10px);
}

@media (min-width: 768px) {
  .folder-icon-grid:not(.folder-icon-grid--compact) {
    width: 60px;
    height: 60px;
  }
}

.folder-icon-grid--single {
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
}

.folder-icon-grid--single > :first-child {
  width: min(44px, 100%);
  height: min(44px, 100%);
}

/* 按实际网格跨度铺满外框，在底部留出独立的标题行。 */
.desktop-folder-sized {
  height: 100%;
}

.desktop-folder-sized > button {
  height: 100%;
}

.folder-icon-grid--compact {
  inset: 0 0 20px;
  width: auto;
  height: auto;
  transform: none;
  place-items: center;
  gap: var(--folder-gap, 5px);
  padding: var(--folder-inset, 6px);
}

.folder-icon-grid--compact.folder-icon-grid--no-label {
  bottom: 0;
}

.folder-icon-grid--compact .folder-cover-link {
  width: min(100%, var(--folder-thumbnail, 36px));
  height: min(100%, var(--folder-thumbnail, 36px));
}

.folder-cover-link[href]:hover,
.folder-cover-link[href]:focus-visible {
  background: rgb(255 255 255 / 14%);
}

.folder-cover-link[href]:focus-visible {
  outline: 2px solid rgb(255 255 255 / 75%);
  outline-offset: 1px;
}

.desktop-folder-sized .desktop-icon-label {
  flex-shrink: 0;
}

@media (prefers-reduced-motion: reduce) {
  .folder-icon-tile { transition: none; }
  .group:not([data-icon-still]):hover .folder-icon-tile,
  .group[data-folder-drop-target] .folder-icon-tile.folder-icon-drop-target { scale: 1; }
}
</style>
