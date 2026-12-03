<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { featureWindow } from '@/app/registry'
import type { WindowView } from '@/contracts/windows'
import type { Translate } from '@/i18n'
import type { WindowPlacement } from '@/shared/windows/geometry'
import { useWindowsStore } from './windows'
import WindowFrame from './WindowFrame.vue'

const props = defineProps<{ t: Translate; resolveWindow?: (id: string) => WindowView | undefined }>()
const windows = useWindowsStore()

const host = ref<HTMLElement | null>(null)
const returnFocus = new Map<string, HTMLElement>()
function frameFor(id: string): HTMLElement | null | undefined {
  return host.value?.querySelector<HTMLElement>(`[data-window-id="${CSS.escape(id)}"]`)
}

function openWindow(id: string, title: string, placement: WindowPlacement, payloadId?: string): void {
  const trigger = document.activeElement
  if (trigger instanceof HTMLElement && trigger !== document.body && !frameFor(id)?.contains(trigger)) {
    returnFocus.set(id, trigger)
  }
  windows.open(id, title, placement, payloadId)
  void nextTick(() => {
    if (windows.visible.at(-1)?.id !== id) return
    const frame = frameFor(id)
    if (!frame?.contains(document.activeElement)) frame?.focus({ preventScroll: true })
  })
}

function closeWindow(id: string, transferFocusTo?: string): void {
  const isTop = windows.visible.at(-1)?.id === id
  const trigger = returnFocus.get(id)
  returnFocus.delete(id)
  if (transferFocusTo && trigger) returnFocus.set(transferFocusTo, trigger)
  windows.close(id)
  const nextTop = windows.visible.at(-1)?.id
  if (isTop) {
    void nextTick(() => {
      if (windows.visible.at(-1)?.id !== nextTop) return
      const target = trigger?.isConnected ? trigger : nextTop ? frameFor(nextTop) : null
      target?.focus({ preventScroll: true })
    })
  }
}

function closeTopmostWindow(): void {
  const topmost = windows.visible.at(-1)
  if (topmost) closeWindow(topmost.id)
}

function measure(): void {
  windows.setViewport({ width: window.innerWidth, height: window.innerHeight })
}

const renderedWindows = computed(() => windows.visible.map((instance) => ({
  instance,
  view: props.resolveWindow?.(instance.id) ?? featureView(instance.id, instance.payloadId),
})))
const hasWindows = computed(() => renderedWindows.value.length > 0)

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

function payloadFor(id: string): string | undefined {
  return windows.get(id)?.payloadId
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
  const topmost = windows.visible.at(-1)
  if (topmost) closeWindow(topmost.id)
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

defineExpose({ openFeatureWindow, openWindow, closeWindow, payloadFor })
</script>

<template>
  <div ref="host" class="pointer-events-none fixed inset-0 z-[250]">
    <button
      v-if="hasWindows"
      type="button"
      class="pointer-events-auto absolute inset-0 z-0 animate-fadeIn cursor-default bg-black/20 backdrop-blur-[2px]"
      :aria-label="t('window.close')"
      data-window-backdrop
      tabindex="-1"
      @click="closeTopmostWindow"
    />
    <WindowFrame
      v-for="{ instance, view } in renderedWindows"
      :key="instance.id"
      :title="view?.title ?? instance.title"
      :close-label="t('window.close')"
      :fullscreen-label="t(instance.fullscreen ? 'window.restore' : 'window.fullscreen')"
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
      :z="instance.z"
      :viewport="windows.viewport"
      @move="windows.setRect(instance.id, $event)"
      @resize="windows.setRect(instance.id, $event)"
      @focus="windows.focus(instance.id)"
      @close="closeWindow(instance.id)"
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
  </div>
</template>
