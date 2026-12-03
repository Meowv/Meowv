<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { featureWindow } from '@/app/registry'
import type { WindowOpenOptions, WindowView, WindowViewSource } from '@/contracts/windows'
import type { Translate } from '@/i18n'
import type { WindowPlacement } from '@/shared/windows/geometry'
import { useWindowsStore } from './windows'
import WindowDock from './WindowDock.vue'
import WindowFrame from './WindowFrame.vue'

const props = defineProps<{
  t: Translate
  resolveWindow?: (window: WindowViewSource) => WindowView | undefined
  suspended?: boolean
  dockDisabled?: boolean
}>()
const windows = useWindowsStore()
const host = ref<HTMLElement | null>(null)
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
  if (!windows.isOpen(id)) {
    const previousTrigger = sourceId ? returnFocus.get(sourceId) : undefined
    const trigger = previousTrigger ?? document.activeElement
    if (trigger instanceof HTMLElement && trigger !== document.body &&
        (!sourceId || !frameFor(sourceId)?.contains(trigger))) {
      returnFocus.set(id, trigger)
    }
  }
  if (sourceId) {
    returnFocus.delete(sourceId)
    contentFocus.delete(sourceId)
  }
  windows.open(id, title, placement, payloadId, options)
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

function closeWindow(id: string): void {
  const active = frameFor(id)?.contains(document.activeElement) ||
    (windows.activeModal?.id === id && !props.suspended)
  const trigger = returnFocus.get(id)
  returnFocus.delete(id)
  contentFocus.delete(id)
  windows.close(id)
  if (active) restoreAfterHide(trigger)
}

function minimizeWindow(id: string): void {
  windows.minimize(id)
  restoreAfterHide(undefined, id)
}

function activateWindow(id: string): boolean {
  if (!windows.isOpen(id)) return false
  if (!props.suspended && (!windows.activeModal || windows.activeModal.id === id)) {
    windows.activate(id)
    focusFrame(id, true)
  }
  return true
}

function activateFromDock(id: string): void {
  if (!props.dockDisabled) activateWindow(id)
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

const dockEntries = computed(() => {
  const byId = new Map(renderedWindows.value.map((entry) => [entry.instance.id, entry]))
  return windows.instances.flatMap((instance) => {
    const item = byId.get(instance.id)?.view?.dock
    return item ? [{ ...item, windowId: instance.id, minimized: instance.minimized }] : []
  })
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

defineExpose({ openFeatureWindow, openWindow, closeWindow, activateWindow })
</script>

<template>
  <div ref="host" v-show="!suspended" class="pointer-events-none fixed inset-0 z-[250]">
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
      v-show="!instance.minimized"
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
      v-if="dockEntries.length"
      :entries="dockEntries"
      :active-id="windows.visible.at(-1)?.id"
      :inert="windows.activeModal || dockDisabled ? '' : undefined"
      :style="{ zIndex: dockZ }"
      :t="t"
      @activate="activateFromDock"
    />
  </div>
</template>
