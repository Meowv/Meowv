<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { clearPointerFocus, markPointerFocus } from '@/shared/windows/popupFocus'
import { FOLDER_PREVIEW_LIMIT, folderPreviewNodes } from '../utils/icon'
import { useSiteIcon } from '@/features/providers/useSiteIcon'
import { desktopItemTitle } from '../utils/itemTitle'
import { useSettingsStore } from '../stores/settings'
import DesktopFolderPreviewIcon from './DesktopFolderPreviewIcon.vue'
import DesktopRenameInput from './DesktopRenameInput.vue'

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

const settings = useSettingsStore()
const label = computed(() => desktopItemTitle(props.item, settings.t) || settings.t('common.untitled'))
const { icon, imageSrc, onImageError } = useSiteIcon(
  () => props.item,
  () => props.faviconBaseUrl,
)

const isFolder = computed(() => props.item.type === 'folder')
const showImage = computed(() => Boolean(imageSrc.value))
const previewNodes = computed(() => (isFolder.value && props.item.children ? folderPreviewNodes(props.item.children) : []))
const folderGrid = ref<HTMLElement | null>(null)
const loadPreviewIcons = ref(false)
const emptyPreviewSlots = computed(() => {
  const count = previewNodes.value.length
  if (count < 2) return 0
  return FOLDER_PREVIEW_LIMIT - (loadPreviewIcons.value ? count : 0)
})

watch(folderGrid, (grid, _, onCleanup) => {
  if (!grid || loadPreviewIcons.value) return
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
  'w-[56px] h-[56px] md:w-[60px] md:h-[60px] rounded-[var(--radius-icon)]',
  'relative flex items-center justify-center overflow-hidden transition-[transform,scale,box-shadow,background-color] duration-200 ease-out isolate will-change-transform',
  // 有图案的项保持透明；无图案的项加玻璃卡片，保证标题可读。
  isFolder.value || showImage.value || icon.value.kind === 'glyph'
    ? ''
    : 'bg-white/[0.08] border border-white/15 shadow-lg',
  isFolder.value ? 'folder-icon-tile' : '',
  props.isFolderDropTarget ? 'folder-icon-drop-target' : '',
  props.isDropTarget && !props.isDragging
    ? 'ring-1 ring-white/35'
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
</script>

<template>
  <div class="relative w-[80px]">
    <button
      type="button"
      class="group flex w-full cursor-pointer flex-col items-center rounded-xl border-0 bg-transparent p-0 text-center transition-opacity duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      :data-item-id="item.id"
      :data-folder-drop-target="isFolderDropTarget || undefined"
      :data-icon-still="preview || renaming || isDragging || undefined"
      :data-dragging="isDragging ? 'true' : undefined"
      :class="{ 'opacity-30': isDragging, 'pointer-events-none': renaming }"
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
        <span v-if="isFolder" ref="folderGrid" class="folder-icon-grid" :class="{ 'folder-icon-grid--single': previewNodes.length === 1 }" aria-hidden="true">
          <DesktopFolderPreviewIcon
            v-for="node in loadPreviewIcons ? previewNodes : []"
            :key="node.id"
            :item="node"
            :favicon-base-url="faviconBaseUrl"
          />
          <span
            v-for="slot in emptyPreviewSlots"
            :key="`empty-${slot}`"
            class="rounded-[3px] bg-white/[0.04]"
          />
          <svg v-if="!previewNodes.length" data-empty-folder-glyph viewBox="0 0 24 24" width="27" height="27" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="text-white/65">
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
          </svg>
        </span>

        <!-- 非方形图案保持比例，与原实现的 78% contain 区域一致。 -->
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
        class="pointer-events-none mt-1 h-4 w-full truncate px-0.5 text-center text-[11px] leading-4 font-medium tracking-wide text-white drop-shadow-md transition-colors duration-150"
      >
        {{ renaming ? '' : label }}
      </span>
    </button>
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

@media (forced-colors: active), (prefers-contrast: more) {
  .group:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
}

.folder-icon-tile {
  border: 1px solid rgb(255 255 255 / 12%);
  background: rgb(255 255 255 / 10%);
  backdrop-filter: blur(var(--glass-blur));
}

.group:not([data-icon-still]):hover .folder-icon-tile {
  background-color: rgb(255 255 255 / 15%);
  scale: 1.04;
}

.group[data-folder-drop-target] .folder-icon-tile.folder-icon-drop-target {
  background-color: rgb(255 255 255 / 22%);
  box-shadow: 0 0 0 1px rgb(255 255 255 / 48%);
  scale: 1.09;
}

.folder-icon-grid {
  display: grid;
  width: 100%;
  height: 100%;
  grid-template: repeat(3, minmax(0, 1fr)) / repeat(3, minmax(0, 1fr));
  gap: 3px;
  padding: 8px;
}

.folder-icon-grid--single,
.folder-icon-grid:has([data-empty-folder-glyph]) {
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
}

.folder-icon-grid--single > :first-child {
  width: 28px;
  height: 28px;
  font-size: 15px;
}

@media (prefers-reduced-motion: reduce) {
  .folder-icon-tile { transition: none; }
  .group:not([data-icon-still]):hover .folder-icon-tile,
  .group[data-folder-drop-target] .folder-icon-tile.folder-icon-drop-target { scale: 1; }
}
</style>
