<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { usePopupDrag, usePopupGeometry } from '@/shared/composables/usePopupDrag'
import { usePopupHeaderGlow } from '@/shared/composables/usePopupHeaderGlow'
import DesktopIcon from './DesktopIcon.vue'
import DesktopRenameInput from './DesktopRenameInput.vue'

/**
 * 文件夹展开视图。
 *
 * 视觉参数取自 `tokens.md` §4 / `Desktop.tsx:2381-2398`：40% 黑色遮罩 + 8px 模糊，
 * `max-h-[75vh]` 面板、`rounded-[2.5rem]`、12% 白色填充与 90px 自动列网格。
 *
 * 两个关键行为：
 *   • 遮罩带 `data-folder-dropout`，把子项拖出面板时是拖拽引擎识别的真实放置目标
 *     （对应原实现的 `FOLDER_DROP_OUT_ID`）。
 *   • 标题可就地编辑，文件夹视图内改名路径最短，原实现也是如此。
 */

const props = defineProps<{
  folder: DesktopItem
  draggingId?: string | null
  targetId?: string | null
  keyboardDragging?: boolean
  renamingId?: string | null
  faviconBaseUrl?: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'activate', item: DesktopItem): void
  (event: 'context', payload: { item: DesktopItem; x: number; y: number }): void
  (event: 'pointerdown', payload: { event: PointerEvent; item: DesktopItem }): void
  (event: 'rename', id: string, title: string | null): void
  (event: 'rename-child', id: string, title: string | null, restoreFocus: boolean): void
  (event: 'add'): void
}>()

const surface = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const wrapper = ref<HTMLElement | null>(null)
const dragHandle = ref<HTMLElement | null>(null)
const { glowRef, moveGlow, clearGlow } = usePopupHeaderGlow(dragHandle)
const geometry = usePopupGeometry(wrapper)
const { onPointerDown } = usePopupDrag({
  handle: dragHandle,
  getRect: () => ({ ...geometry.rect.value }),
  setRect: (rect) => { geometry.rect.value = rect },
  viewport: geometry.viewport,
})
let trigger: HTMLElement | null = null
let triggerRect: DOMRect | null = null
let closing = false

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 把面板定位到它所来自的文件夹图标上。 */
function collapsedTransform(): string {
  const target = panel.value?.getBoundingClientRect()
  if (!target) return 'scale(0.95)'
  if (!triggerRect) return 'scale(0.95)'
  const dx = triggerRect.left + triggerRect.width / 2 - (target.left + target.width / 2)
  const dy = triggerRect.top + triggerRect.height / 2 - (target.top + target.height / 2)
  const scale = Math.min(0.6, Math.max(0.12, triggerRect.width / target.width))
  return `translate(${dx}px, ${dy}px) scale(${scale})`
}

onMounted(() => {
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  triggerRect = trigger?.getBoundingClientRect() ?? null
  surface.value?.focus({ preventScroll: true })
  const element = panel.value
  if (!element || prefersReducedMotion() || typeof element.animate !== 'function') return
  element.animate(
    [{ transform: collapsedTransform(), opacity: 0.65 }, { transform: 'none', opacity: 1 }],
    { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  )
})

/** 卸载前反向播放展开动画。 */
function requestClose(): void {
  if (closing) return
  const element = panel.value
  if (!element || prefersReducedMotion() || typeof element.animate !== 'function') {
    emit('close')
    return
  }
  closing = true
  const animation = element.animate(
    [{ transform: 'none', opacity: 1 }, { transform: collapsedTransform(), opacity: 0.6 }],
    { duration: 160, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
  )
  void animation.finished.then(() => emit('close'), () => emit('close'))
}
onBeforeUnmount(() => {
  if (surface.value?.contains(document.activeElement) && trigger?.isConnected) {
    trigger.focus({ preventScroll: true })
  }
})

function onKeydown(event: KeyboardEvent): void {
  if (props.keyboardDragging || event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
  event.preventDefault()
  requestClose()
}

const renaming = ref(false)
const titleButton = ref<HTMLButtonElement | null>(null)
const children = computed(() => props.folder.children ?? [])

function finishRename(title: string | null, restoreFocus: boolean): void {
  renaming.value = false
  emit('rename', props.folder.id, title)
  if (restoreFocus) void nextTick(() => titleButton.value?.focus({ preventScroll: true }))
}

</script>

<template>
  <div
    class="fixed inset-0 z-50 flex animate-fadeIn items-center justify-center bg-black/40 p-4 backdrop-blur-lg sm:p-12"
    ref="surface"
    tabindex="-1"
    data-folder-dropout
    @keydown="onKeydown"
    role="dialog"
    aria-modal="true"
    :aria-label="folder.title"
    @click.self="requestClose()"
  >
    <div
      ref="wrapper"
      class="flex w-auto max-w-[90vw] flex-col items-start"
      :style="geometry.style.value"
      @click.self="emit('close')"
    >
      <!-- 文件夹标题位于圆角面板上方，与参考实现一致；整块标题区兼作拖拽手柄。 -->
      <div
        ref="dragHandle"
        class="relative isolate shrink-0 self-stretch overflow-hidden pb-5 pl-6 sm:pl-10"
        data-popup-drag-handle
        @pointerdown.capture="clearGlow"
        @pointerdown="onPointerDown"
        @pointermove="moveGlow"
        @pointerleave="clearGlow"
      >
        <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
        <DesktopRenameInput
          v-if="renaming"
          :title="folder.title"
          :label="t('desktop.rename')"
          class="max-w-[min(400px,70vw)] px-1 text-2xl font-bold tracking-wide sm:text-3xl"
          @finish="finishRename"
        />
        <button
          v-else
          ref="titleButton"
          type="button"
          class="group flex items-center gap-2 transition-opacity hover:opacity-80"
          :title="t('desktop.folderRenameHint')"
          @click="renaming = true"
          @keydown.f2.prevent="renaming = true"
        >
          <h2 class="text-2xl font-bold tracking-wide text-white drop-shadow-lg sm:text-3xl">{{ folder.title }}</h2>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="shrink-0 text-white/30 transition-colors group-hover:text-white/60">
            <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
          </svg>
        </button>
      </div>

      <div
        ref="panel"
        class="desktop-glass-light relative flex max-h-[75vh] w-full flex-col overflow-hidden rounded-[2.5rem] border border-white/20 bg-white/[0.12] shadow-2xl backdrop-blur-3xl animate-scaleIn"
        data-folder-panel
        @click.stop
      >
        <div class="no-scrollbar w-full flex-1 overflow-y-auto px-1 py-6 sm:px-6 sm:py-10 md:px-10 lg:px-14">
          <div
            class="mx-auto grid content-start select-none justify-items-center gap-[24px] md:gap-[60px]"
            style="max-width: 900px; grid-template-columns: repeat(auto-fit, 90px)"
            data-drag-grid
          >
            <div
              v-for="child in children"
              :key="child.id"
              class="border-0 bg-transparent p-0 focus:outline-none"
              @pointerdown="!renaming && emit('pointerdown', { event: $event, item: child })"
            >
              <DesktopIcon
                :item="child"
                :renaming="renamingId === child.id"
                :is-dragging="draggingId === child.id"
                :is-drop-target="targetId === child.id"
                :favicon-base-url="faviconBaseUrl"
                @activate="emit('activate', $event)"
                @rename="(title, restore) => emit('rename-child', child.id, title, restore)"
                @context="emit('context', $event)"
              />
            </div>

            <!-- 文件夹内直接新增链接，写入当前文件夹。 -->
            <button
              type="button"
              class="group flex w-[80px] flex-col items-center rounded-xl border-0 bg-transparent p-0 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              :title="t('desktop.addLink')"
              data-folder-add
              @click="emit('add')"
            >
              <span class="flex h-[56px] w-[56px] items-center justify-center rounded-[18px] border-2 border-dashed border-white/15 bg-white/[0.06] transition-all duration-300 group-hover:scale-110 group-hover:border-white/30 group-hover:bg-white/10">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="text-white/30 transition-colors group-hover:text-white/70"><path d="M12 5v14M5 12h14" /></svg>
              </span>
              <span class="mt-1 text-[11px] font-medium tracking-wide text-white/30 group-hover:text-white/70">{{ t('desktop.addLink') }}</span>
            </button>

            <div v-if="children.length === 0" class="col-span-full w-full py-12 text-center text-white/50">
              {{ t('desktop.folderEmpty') }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
