<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { folderPreviewNodes } from '../utils/icon'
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
  (event: 'activate', item: DesktopItem): void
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
  <div class="relative w-[80px]">
    <button
      type="button"
      class="group flex w-full cursor-pointer flex-col items-center rounded-xl border-0 bg-transparent p-0 text-center transition-opacity duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      :data-item-id="item.id"
      :data-dragging="isDragging ? 'true' : undefined"
      :class="{ 'opacity-30': isDragging, 'pointer-events-none ring-1 ring-white/40': renaming }"
      :tabindex="renaming ? -1 : undefined"
      :aria-grabbed="isDragging"
      :aria-label="label"
      :title="label"
      @click="activate"
      @contextmenu="onContextMenu"
      @dragstart.prevent
    >
      <span :class="tileClasses" data-icon-tile>
        <!-- 文件夹缩略图：3×3 网格中最多九个叶子图标。 -->
        <span v-if="isFolder" ref="folderGrid" class="grid h-full w-full grid-cols-3 grid-rows-3 gap-[3px] p-2" aria-hidden="true">
          <template v-if="previewNodes.length > 0">
            <template v-if="loadPreviewIcons">
              <DesktopFolderPreviewIcon
                v-for="node in previewNodes"
                :key="node.id"
                :item="node"
                :favicon-base-url="faviconBaseUrl"
              />
            </template>
            <span
              v-for="empty in (loadPreviewIcons ? 9 - previewNodes.length : 9)"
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
        class="pointer-events-none mt-1 w-full truncate px-0.5 text-center text-[11px] font-medium tracking-wide text-white drop-shadow-md transition-colors duration-150"
      >
        <span :class="{ invisible: renaming }">{{ label }}</span>
      </span>
    </button>
    <DesktopRenameInput
      v-if="renaming"
      :title="item.title"
      :label="settings.t('desktop.rename')"
      class="absolute bottom-0 left-1/2 z-10 h-[19px] w-[80px] -translate-x-1/2 px-1 text-center text-[11px] font-medium tracking-wide"
      @finish="(title, restoreFocus) => emit('rename', title, restoreFocus)"
    />
  </div>
</template>
