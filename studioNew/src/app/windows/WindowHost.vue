<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { featureWindow } from '@/app/registry'
import type { DockEntry, DockPin, WindowOpenOptions, WindowView, WindowViewSource } from '@/contracts/windows'
import type { Translate } from '@/i18n'
import type { WindowPlacement } from '@/shared/windows/geometry'
import { useWindowsStore } from './windows'
import WindowDock from './WindowDock.vue'
import WindowFrame from './WindowFrame.vue'
import { useDockMotion } from './useDockMotion'

const props = defineProps<{
  t: Translate
  resolveWindow?: (window: WindowViewSource) => WindowView | undefined
  suspended?: boolean
  dockDisabled?: boolean
  dockPins?: readonly DockPin[]
  dockDropIndex?: number
  dockFaviconBaseUrl?: string
  suppressDockClick?: () => boolean
}>()
const emit = defineEmits<{
  activatePin: [id: string, trigger: HTMLElement]
  dragPin: [id: string, event: PointerEvent]
  unpin: [id: string]
}>()
const windows = useWindowsStore()
const host = ref<HTMLElement | null>(null)
const motion = useDockMotion(host)
const returnFocus = new Map<string, HTMLElement>()
const contentFocus = new Map<string, HTMLElement>()

function frameFor(id: string): HTMLElement | null | undefined {
  return host.value?.querySelector<HTMLElement>(`[data-window-id="${CSS.escape(id)}"]`)
}

function focusFrame(id: string, restoreContent = false): void {
  void nextTick(() => {
    if (props.suspended || windows.visible.at(-1)?.id !== id) return
    const frame = frameFor(id)
    if (!frame || frame.contains(document.activeElement)) return
    const previous = restoreContent ? contentFocus.get(id) : undefined
    const target = previous?.isConnected && frame.contains(previous) && !previous.closest('[inert]')
      ? previous
      : frame
    target.focus({ preventScroll: true })
  })
}

function openWindow(
  id: string, title: string, placement: WindowPlacement, payloadId?: string, options?: WindowOpenOptions,
): void {
  const sourceId = options?.replaceId
  const opening = !windows.isOpen(id)
  const launcher = opening && payloadId
    ? host.value?.closest('[data-desktop-root]')?.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(payloadId)}"]`)
    : undefined
  const origin = launcher?.getBoundingClientRect()
  if (opening) {
    const previousTrigger = sourceId ? returnFocus.get(sourceId) : undefined
    const trigger = previousTrigger ?? document.activeElement
    if (trigger instanceof HTMLElement && trigger !== document.body &&
        (!sourceId || !frameFor(sourceId)?.contains(trigger))) {
      returnFocus.set(id, trigger)
    }
  }
  if (sourceId) {
    motion.forget(sourceId)
    returnFocus.delete(sourceId)
    contentFocus.delete(sourceId)
  }
  const wasMinimized = windows.get(id)?.minimized
  if (wasMinimized) {
    activateWindow(id)
    return
  }
  windows.open(id, title, placement, payloadId, options)
  if (opening && payloadId && options?.modal === false && !dockBlocked.value) {
    motion.restore(id, payloadId, () => frameFor(id), origin)
  }
  focusFrame(id, true)
}

function restoreAfterHide(trigger?: HTMLElement, dockId?: string): void {
  const nextTop = windows.visible.at(-1)
  void nextTick(() => {
    if (props.suspended || windows.visible.at(-1)?.id !== nextTop?.id) return
    const dockButton = dockId
      ? host.value?.querySelector<HTMLElement>(`[data-dock-window="${CSS.escape(dockId)}"]`)
      : undefined
    const fallback = nextTop ? frameFor(nextTop.id) : host.value?.closest<HTMLElement>('[data-desktop-root]')
    const target = [nextTop?.modal ? fallback : undefined, trigger, dockButton, fallback]
      .find((candidate) => candidate?.isConnected && !candidate.closest('[inert], [data-window-minimized]'))
    target?.focus({ preventScroll: true })
  })
}

function closeWindow(id: string, fromDock = false): void {
  motion.forget(id)
  const active = frameFor(id)?.contains(document.activeElement) ||
    (windows.activeModal?.id === id && !props.suspended)
  const trigger = returnFocus.get(id)
  returnFocus.delete(id)
  contentFocus.delete(id)
  windows.close(id)
  if (active || fromDock) restoreAfterHide(trigger)
}

function minimizeWindow(id: string, moveFocus = true): boolean {
  const instance = windows.get(id)
  const entry = dockEntries.value.find((item) => item.windowId === id)
  if (!instance || instance.minimized || !entry || dockBlocked.value) return false
  motion.minimize(id, entry.key, frameFor(id))
  windows.minimize(id)
  if (moveFocus) restoreAfterHide(undefined, id)
  return true
}

function minimizeDesktopWindows(): void {
  let last: string | undefined
  for (const instance of windows.visible) {
    if (!instance.modal && minimizeWindow(instance.id, false)) last = instance.id
  }
  if (last) restoreAfterHide(undefined, last)
}

function activateWindow(id: string): boolean {
  const instance = windows.get(id)
  if (!instance) return false
  if (!props.suspended && (!windows.activeModal || windows.activeModal.id === id)) {
    const entry = instance.minimized && !dockBlocked.value
      ? dockEntries.value.find((item) => item.windowId === id)
      : undefined
    if (windows.visible.at(-1)?.id !== id) windows.activate(id)
    if (entry) motion.restore(id, entry.key, () => frameFor(id))
    focusFrame(id, true)
  }
  return true
}

function activateFromDock(entry: DockEntry, trigger: HTMLElement): void {
  if (dockBlocked.value || props.suppressDockClick?.()) return
  if (entry.windowId) activateWindow(entry.windowId)
  else emit('activatePin', entry.key, trigger)
}

function rememberContentFocus(id: string, event: FocusEvent): void {
  if (event.target instanceof HTMLElement && !event.target.closest('[data-window-header]') &&
      event.target !== event.currentTarget) {
    contentFocus.set(id, event.target)
  }
  if (windows.visible.at(-1)?.id !== id) activateWindow(id)
}

const renderedWindows = computed(() => windows.ordered.map((instance, index) => ({
  instance,
  z: (index + 1) * 3,
  view: props.resolveWindow?.(instance) ?? featureView(instance.id, instance.payloadId),
})))
const modalZ = computed(() => renderedWindows.value.find(
  ({ instance }) => instance.id === windows.activeModal?.id,
)?.z)
const dockZ = computed(() => renderedWindows.value.filter(({ instance }) => !instance.modal).length * 3 + 1)

const dockEntries = computed<DockEntry[]>(() => {
  const byId = new Map(renderedWindows.value.map((entry) => [entry.instance.id, entry]))
  const running = new Map(windows.instances.flatMap((instance) => {
    const item = byId.get(instance.id)?.view?.dock
    return item ? [[item.key, { ...item, windowId: instance.id, minimized: instance.minimized }] as const] : []
  }))
  const pinned = (props.dockPins ?? []).map((pin) => {
    const active = running.get(pin.key)
    running.delete(pin.key)
    return { ...pin, ...active, pinned: true }
  })
  return [...pinned, ...running.values()]
})

const dockBlocked = computed(() => !!windows.activeModal || !!props.suspended || !!props.dockDisabled)
watch(dockBlocked, (blocked) => {
  if (blocked) motion.cancelAll()
})

// A desktop item may be removed or replaced while its window is open or minimized.
watch(renderedWindows, (entries) => {
  for (const { instance, view } of entries) {
    if (!instance.modal && !view) closeWindow(instance.id)
  }
})

function featureView(id: string, payloadId?: string): WindowView | undefined {
  const entry = featureWindow(id)
  if (!entry) return undefined
  const key = typeof entry.titleKey === 'function' ? entry.titleKey(payloadId) : entry.titleKey
  return { title: props.t(key), component: entry.component, props: entry.props?.(props.t, payloadId) }
}

function openFeatureWindow(id: string, payloadId?: string): boolean {
  const entry = featureWindow(id)
  if (!entry) return false
  const key = typeof entry.titleKey === 'function' ? entry.titleKey(payloadId) : entry.titleKey
  openWindow(id, props.t(key), entry.placement, payloadId)
  return true
}

function measure(): void {
  motion.cancelAll()
  windows.setViewport({ width: window.innerWidth, height: window.innerHeight })
}

function onKeydown(event: KeyboardEvent): void {
  if (props.suspended || (props.dockDisabled && !windows.activeModal) || event.key !== 'Escape' ||
      event.defaultPrevented || event.isComposing) return
  const topmost = windows.visible.at(-1)
  if (topmost && (topmost.modal || frameFor(topmost.id)?.contains(document.activeElement))) {
    event.preventDefault()
    closeWindow(topmost.id)
  }
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  window.removeEventListener('keydown', onKeydown)
})

defineExpose({ openFeatureWindow, openWindow, closeWindow, activateWindow, minimizeDesktopWindows })
</script>

<template>
  <div ref="host" v-show="!suspended" class="pointer-events-none fixed inset-0 z-[250]" data-window-host>
    <button
      v-if="windows.activeModal && modalZ !== undefined"
      type="button"
      class="pointer-events-auto absolute inset-0 animate-fadeIn cursor-default bg-black/20 backdrop-blur-[2px]"
      :style="{ zIndex: modalZ - 1 }"
      :aria-label="t('window.close')"
      data-window-backdrop
      tabindex="-1"
      @click="closeWindow(windows.activeModal.id)"
    />
    <WindowFrame
      v-for="{ instance, view, z } in renderedWindows"
      v-show="!instance.minimized || motion.departing.value.has(instance.id)"
      :key="instance.id"
      :id="instance.id"
      :title="view?.title ?? instance.title"
      :close-label="t('window.close')"
      :fullscreen-label="t(instance.fullscreen ? 'window.restore' : 'window.fullscreen')"
      :minimize-label="view?.dock ? t('window.minimize') : undefined"
      :window-id="instance.id"
      :rect="instance.rect"
      :fullscreen="instance.fullscreen"
      :resizable="!instance.placement.compact"
      :content-sized="instance.placement.contentSized"
      :header-style="view?.headerStyle"
      :title-style="view?.titleStyle"
      :tinted-header="view?.tintedHeader"
      :show-edit="!!view?.edit"
      :edit-label="view?.edit?.label"
      :strong-glass="view?.strongGlass"
      :minimized="instance.minimized"
      :custom-enter-animation="!!view?.dock"
      :borderless="!!view?.dock"
      :modal="instance.modal"
      :inert="instance.minimized || (windows.activeModal && windows.activeModal.id !== instance.id) ? '' : undefined"
      :z="z"
      :viewport="windows.viewport"
      @move="windows.setRect(instance.id, $event)"
      @resize="windows.setRect(instance.id, $event)"
      @focus="activateWindow(instance.id)"
      @focusin="rememberContentFocus(instance.id, $event)"
      @close="closeWindow(instance.id)"
      @minimize="minimizeWindow(instance.id)"
      @toggle-fullscreen="windows.setFullscreen(instance.id, !instance.fullscreen)"
      @edit="view?.edit?.run()"
    >
      <template v-if="view?.titleAction" #title-actions>
        <component :is="view.titleAction.component" v-bind="view.titleAction.props" />
      </template>
      <component
        v-if="view"
        :is="view.component"
        :key="view.key"
        v-bind="view.props"
        v-on="view.listeners ?? {}"
        @close="closeWindow(instance.id)"
      />
    </WindowFrame>
    <WindowDock
      v-if="dockPins || dockEntries.length"
      :entries="dockEntries"
      :drop-index="dockDropIndex"
      :favicon-base-url="dockFaviconBaseUrl"
      :active-id="windows.visible.at(-1)?.id"
      :disabled="dockBlocked"
      :inert="dockBlocked ? '' : undefined"
      :style="{ zIndex: dockZ }"
      :t="t"
      @activate="activateFromDock"
      @minimize="(id) => minimizeWindow(id)"
      @drag-pin="(key, event) => !dockBlocked && emit('dragPin', key, event)"
      @unpin="(key) => !dockBlocked && emit('unpin', key)"
      @close="(id) => !dockBlocked && closeWindow(id, true)"
    />
  </div>
</template>
