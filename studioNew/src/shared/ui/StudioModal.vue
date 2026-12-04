<script setup lang="ts">
import { SystemIcon, UiIcon } from '@/shared/icons';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue'
import { defaultT } from '@/i18n'
import { restorePopupFocus } from '@/shared/windows/popupFocus'
import type { WindowRect } from '@/shared/windows/geometry'
import { clampPopupRect, usePopupDrag, usePopupGeometry } from '@/shared/composables/usePopupDrag'
import { usePopupHeaderGlow } from '@/shared/composables/usePopupHeaderGlow'
import './desktop-window/desktop-window.css'

/**
 * 共享的 macOS 风格模态框，供不属于功能窗口的桌面对话框使用。
 * 视觉常量与参考桌面对话框一致。
 */
const props = withDefaults(
  defineProps<{
    title: string
    closeLabel: string
    maxWidth?: number | string
    maxHeight?: string
    zIndex?: number
    fullscreenOnMobile?: boolean
    desktopApp?: boolean
    bottomInset?: number
    /** 表单有未保存内容时忽略 Esc、遮罩与标题栏关闭，直到用户显式取消。 */
    dirty?: boolean
    closeOnBackdrop?: boolean
    pointerReturnFocus?: HTMLElement
    /** 标题栏拖动默认开启；少数需要固定在原位的弹框可显式关闭。 */
    draggable?: boolean
    /** 标题栏绿灯是否切换最大化。 */
    maximizable?: boolean
    /** 提供后在标题右侧显示主题色打勾确认按钮。 */
    confirmLabel?: string
    confirmDisabled?: boolean
  }>(),
  {
    maxWidth: 560,
    maxHeight: 'calc(100vh - 3rem)',
    zIndex: 300,
    fullscreenOnMobile: false,
    dirty: false,
    closeOnBackdrop: true,
    draggable: true,
    maximizable: true,
    confirmDisabled: false,
  },
)

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'confirm'): void
}>()

const panel = ref<HTMLElement | null>(null)
const header = ref<HTMLElement | null>(null)
const { glowRef, moveGlow, clearGlow } = usePopupHeaderGlow(header)
let returnFocus: HTMLElement | null = null
let keyboardNavigationUsed = false
const maximized = ref(false)
let restoreRect: WindowRect | undefined

const rootStyle = computed<CSSProperties>(() => ({
  zIndex: props.zIndex,
  '--studio-modal-width': typeof props.maxWidth === 'number' ? `${props.maxWidth}px` : props.maxWidth,
  '--studio-modal-height': props.maxHeight,
  '--studio-modal-bottom-inset': `${props.bottomInset ?? 0}px`,
}))

// 共享几何与拖拽：面板默认居中，拖动后只改 fixed 定位，不动入场动画使用的 transform。
const geometry = usePopupGeometry(panel, {
  margin: props.desktopApp ? 0 : undefined,
  bottomInset: () => props.bottomInset ?? 0,
})
watch(() => props.bottomInset, () => void nextTick(() => geometry.measure(false)))
const panelStyle = computed<CSSProperties>(() => ({
  ...geometry.style.value,
  zIndex: 1,
  ...(maximized.value
    ? { width: '100vw', height: props.desktopApp ? 'calc(100dvh - var(--studio-modal-bottom-inset))' : '100vh', maxWidth: 'none', maxHeight: 'none', borderRadius: '0' }
    : {}),
}))
const { onPointerDown } = usePopupDrag({
  handle: header,
  getRect: () => ({ ...geometry.rect.value }),
  setRect: (rect) => { geometry.rect.value = rect },
  viewport: geometry.viewport,
  disabled: computed(() => !props.draggable || maximized.value),
  clamp: props.desktopApp ? (rect, viewport) => clampPopupRect(rect, viewport, 0) : undefined,
})

function close(): void {
  if (props.dirty) return
  emit('close')
}

function toggleMaximize(): void {
  if (!props.maximizable) return
  if (maximized.value) {
    maximized.value = false
    if (restoreRect) geometry.rect.value = restoreRect
    restoreRect = undefined
  } else {
    restoreRect = { ...geometry.rect.value }
    maximized.value = true
    geometry.rect.value = {
      x: 0,
      y: 0,
      width: geometry.viewport.value.width,
      height: geometry.viewport.value.height,
    }
  }
  void nextTick(() => geometry.measure(false))
}

function keepTabInPanel(event: KeyboardEvent): void {
  if (event.key !== 'Tab' || event.defaultPrevented || !panel.value) return
  keyboardNavigationUsed = true
  const controls = [...panel.value.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]',
  )].filter((element) => element.tabIndex >= 0 && !element.closest('[inert]') && element.getClientRects().length > 0)
  const edge = event.shiftKey ? controls[0] : controls.at(-1)
  if (document.activeElement !== edge && document.activeElement !== panel.value) return
  event.preventDefault()
  const next = event.shiftKey ? controls.at(-1) : controls[0]
  next?.focus()
}

function onContextMenu(event: MouseEvent): void {
  // 全局处理器已覆盖整个文档；这里只补上模态框内的阻止冒泡边界。
  event.preventDefault()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
  event.preventDefault()
  close()
}

onMounted(() => {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  document.addEventListener('keydown', onKeydown)
  void nextTick(() => {
    if (!panel.value?.contains(document.activeElement)) panel.value?.focus({ preventScroll: true })
  })
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  const pointerTrigger = props.pointerReturnFocus
  if (pointerTrigger?.isConnected) restorePopupFocus(pointerTrigger, !keyboardNavigationUsed)
  else restorePopupFocus(returnFocus)
})
</script>

<template>
  <div
    class="studio-modal-root fixed inset-0 flex items-center justify-center p-0 sm:p-6 md:p-12"
    :class="{ 'studio-app-modal': desktopApp }"
    :style="rootStyle"
    data-studio-modal
  >
    <button
      type="button"
      class="studio-modal-backdrop absolute inset-0 animate-fadeIn cursor-default"
      :aria-label="closeOnBackdrop ? closeLabel : undefined"
      :aria-hidden="!closeOnBackdrop"
      data-studio-modal-backdrop
      tabindex="-1"
      @pointerdown="!closeOnBackdrop && $event.preventDefault()"
      @click="closeOnBackdrop && close()"
    />

    <section
      ref="panel"
      class="studio-modal-panel desktop-glass-light animate-scaleIn relative flex flex-col overflow-hidden"
      :class="[
        { 'desktop-app-window': desktopApp },
        fullscreenOnMobile
          ? 'h-full w-full rounded-none border-0 max-sm:after:hidden sm:h-auto sm:max-h-[var(--studio-modal-height)] sm:w-[min(100%,var(--studio-modal-width))] sm:rounded-[var(--radius-dialog)] sm:border md:rounded-[var(--radius-dialog-md)]'
          : 'max-h-[var(--studio-modal-height)] w-[min(calc(100vw-2rem),var(--studio-modal-width))] rounded-[var(--radius-dialog)] border md:rounded-[var(--radius-dialog-md)]',
      ]"
      :data-app-window-flush="maximized ? '' : undefined"
      :style="panelStyle"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      :data-studio-modal-maximized="maximized ? '' : undefined"
      tabindex="-1"
      @keydown="keepTabInPanel"
      @contextmenu.stop="onContextMenu"
    >
      <header
        ref="header"
        class="desktop-app-titlebar relative isolate grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center overflow-hidden border-b border-transparent bg-[var(--studio-tile)] px-3 md:h-14 md:px-5"
        data-popup-drag-handle
        @pointerdown.capture="clearGlow"
        @pointerdown="onPointerDown"
        @pointermove="moveGlow"
        @pointerleave="clearGlow"
      >
        <span ref="glowRef" class="popup-header-glow" aria-hidden="true" />
        <div class="desktop-app-traffic hidden items-center gap-2.5 md:flex">
          <button
            type="button"
            class="studio-window-light studio-control-glow group flex h-3.5 w-3.5 items-center justify-center rounded-full border border-black/20 bg-[#ff5f56] transition-opacity hover:opacity-80"
            :aria-label="closeLabel"
            data-no-drag
            data-studio-modal-close
            @click="close"
          >
            <SystemIcon name="window-close" :size="8" class="h-2 w-2 text-red-900 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          </button>
          <span class="h-3.5 w-3.5 rounded-full border border-black/20 bg-[#ffbd2e]/80" aria-hidden="true" />
          <button
            v-if="maximizable"
            type="button"
            class="studio-window-light studio-control-glow group flex h-3.5 w-3.5 items-center justify-center rounded-full border border-black/20 bg-[#27c93f] transition-opacity hover:opacity-80"
            :aria-label="maximized ? defaultT('window.restore') : defaultT('window.fullscreen')"
            :aria-pressed="maximized"
            data-no-drag
            data-studio-modal-maximize
            @click.stop="toggleMaximize"
          >
            <SystemIcon
              name="window-fullscreen"
              :size="8"
              class="h-2 w-2 text-green-900 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            />
          </button>
          <span
            v-else
            class="h-3.5 w-3.5 rounded-full border border-black/20 bg-[#27c93f]/50"
            aria-hidden="true"
          />
        </div>

        <span class="desktop-app-title col-start-2 truncate px-3 text-center text-[13px] font-semibold text-[var(--text-secondary)]">
          {{ title }}
        </span>

        <div class="col-start-3 flex items-center justify-end gap-2" data-no-drag>
          <button
            v-if="confirmLabel"
            type="button"
            class="flex h-8 w-8 items-center justify-center rounded-lg bg-transparent text-[var(--studio-accent)] transition-colors hover:bg-[var(--studio-selected)] focus-visible:bg-[var(--studio-focus)] disabled:cursor-not-allowed disabled:opacity-40"
            :aria-label="confirmLabel"
            :title="confirmLabel"
            :disabled="confirmDisabled"
            data-no-drag
            data-studio-modal-confirm
            @click.stop="emit('confirm')"
          >
            <UiIcon name="confirm" :size="16" :stroke="2" />
          </button>
          <button
            type="button"
            class="desktop-app-mobile-control flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--studio-control)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--studio-selected)] hover:text-[var(--text)] md:hidden"
            :aria-label="closeLabel"
            data-no-drag
            data-studio-modal-mobile-close
            @click="close"
          >
            <UiIcon name="close" :size="16" />
          </button>
        </div>
      </header>

      <div class="studio-modal-content min-h-0 flex-1 overflow-hidden">
        <slot />
      </div>
    </section>
  </div>
</template>

<style scoped>
.studio-modal-backdrop {
  background: var(--studio-scrim);
  -webkit-backdrop-filter: blur(2px);
  backdrop-filter: blur(2px);
}

.desktop-app-window .studio-modal-content { background: transparent; }

@media (min-width: 640px) {
  .studio-app-modal { padding: 16px; }
}

@media (max-width: 639px) {
  .studio-modal-panel.desktop-app-window:not([data-app-window-flush]) {
    height: calc(100dvh - var(--studio-modal-bottom-inset));
    border-radius: 0;
  }
}

.studio-modal-content {
  background: transparent;
}
</style>
