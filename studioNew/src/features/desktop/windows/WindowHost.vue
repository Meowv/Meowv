<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useWindowsStore } from '../stores/windows'
import { centredRect, type WindowPlacement } from '@/shared/windows/geometry'
import { featureWindow } from '@/app/registry'
import { useSettingsStore } from '../stores/settings'
import { useDesktopStore } from '../stores/desktop'
import WindowFrame from '../windows/WindowFrame.vue'
import WidgetConfigPanel from '../widgets/WidgetConfigPanel.vue'
import { widgetDetails } from '../registry/widgetDetails'
import type { DesktopItem, WidgetConfig, WidgetSize } from '@/types/desktop'
import { desktopItemTitle } from '../utils/itemTitle'
import { isWidgetConfigurable } from '../utils/widgetConfigurable'

/**
 * 窗口宿主。
 *
 * 功能窗口自己提供内容与初始尺寸；外框、层级与几何由 windows store 负责。
 * 每个窗口主体都是普通组件，因此测试中可以脱离宿主渲染对话框。
 *
 * 键盘：`Escape` 关闭最上层窗口，与原实现浮动对话框一致，
 * 也是无指针时唯一的关闭方式。
 */

const windows = useWindowsStore()
const settings = useSettingsStore()
const desktop = useDesktopStore()

const t = (key: string, params?: Record<string, string | number>) => settings.t(key, params)

const configItem = computed<DesktopItem | null>(() => {
  const instance = windows.get('widget-config')
  if (!instance?.payloadId) return null
  return desktop.flatItems.find((item) => item.id === instance.payloadId) ?? null
})

const host = ref<HTMLElement | null>(null)
const returnFocus = new Map<string, HTMLElement>()
const detailId = computed(() => windows.get('widget-detail')?.payloadId)
const detailItem = computed(() => desktop.flatItems.find((item) => item.id === detailId.value))
const detail = computed(() => detailItem.value?.widgetType && widgetDetails[detailItem.value.widgetType])

function frameFor(id: string): HTMLElement | null | undefined {
  return host.value?.querySelector<HTMLElement>(`[data-window-id="${CSS.escape(id)}"]`)
}

/** 便签详情窗口自绘彩色标题栏，与参考弹窗一致。 */
function noteColorFor(id: string): string | undefined {
  if (id !== 'widget-detail' || detailItem.value?.widgetType !== 'stickyNote') return undefined
  const config = detailItem.value.widgetConfig
  return config?.widgetType === 'stickyNote' ? config.color ?? 'yellow' : 'yellow'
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

function closeWindow(id: string): void {
  const isTop = windows.visible.at(-1)?.id === id
  const trigger = returnFocus.get(id)
  returnFocus.delete(id)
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

watch(detailItem, (value) => {
  if (!value && detailId.value) closeWindow('widget-detail')
})

function measure(): void {
  windows.setViewport({ width: window.innerWidth, height: window.innerHeight })
}

const renderedWindows = computed(() => windows.visible.map((instance) => ({
  instance,
  registration: featureWindow(instance.id),
  title: titleForWindow(instance.id, instance.payloadId, instance.title),
})))
const hasWindows = computed(() => renderedWindows.value.length > 0)

function titleForWindow(id: string, payloadId: string | undefined, fallback: string): string {
  const entry = featureWindow(id)
  if (entry) return t(typeof entry.titleKey === 'function' ? entry.titleKey(payloadId) : entry.titleKey)
  if (id === 'widget-detail' && detail.value) return t(detail.value.titleKey)
  if (id === 'widget-config' && configItem.value) {
    return `${desktopItemTitle(configItem.value, t)} · ${t('widget.config.title')}`
  }
  return fallback
}

function openFeatureWindow(id: string, payloadId?: string): boolean {
  const entry = featureWindow(id)
  if (!entry) return false
  const key = typeof entry.titleKey === 'function' ? entry.titleKey(payloadId) : entry.titleKey
  openWindow(id, t(key), entry.placement, payloadId)
  return true
}

function openWidgetConfig(item: DesktopItem): void {
  // 兜底：无配置字段的组件没有可编辑内容，避免从其他入口打开空表单。
  if (item.type === 'widget' && !isWidgetConfigurable(item)) return
  openWindow(
    'widget-config',
    `${item.title} · ${t('widget.config.title')}`,
    { initialRect: (viewport) => centredRect(640, 560, viewport) },
    item.id,
  )
}

function openWidgetDetail(item: DesktopItem): void {
  const entry = item.widgetType ? widgetDetails[item.widgetType] : undefined
  if (!entry) {
    openWidgetConfig(item)
    return
  }
  openWindow('widget-detail', t(entry.titleKey), {
    initialRect: (viewport) => centredRect(entry.width, entry.height, viewport),
  }, item.id)
}

/** 从详情窗口进入编辑：无配置项时保持详情打开，避免出现空窗口。 */
function editDetail(): void {
  const item = detailItem.value
  if (!item || !isWidgetConfigurable(item)) return
  openWidgetConfig(item)
  closeWindow('widget-detail')
}

function saveWidgetConfig(itemId: string, config: WidgetConfig, size: WidgetSize): void {
  desktop.saveSnapshot()
  desktop.updateItem(itemId, { widgetConfig: config, widgetSize: size })
  closeWindow('widget-config')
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

defineExpose({ openFeatureWindow, openWidgetConfig, openWidgetDetail })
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
      v-for="{ instance, registration, title } in renderedWindows"
      :key="instance.id"
      :title="title"
      :close-label="t('window.close')"
      :fullscreen-label="t(instance.fullscreen ? 'window.restore' : 'window.fullscreen')"
      :window-id="instance.id"
      :rect="instance.rect"
      :fullscreen="instance.fullscreen"
      :resizable="!instance.placement.compact"
      :content-sized="instance.placement.contentSized"
      :note-color="noteColorFor(instance.id)"
      :color-label="t('widget.stickyNote.color')"
      :show-edit="instance.id === 'widget-detail' && !!detailItem && isWidgetConfigurable(detailItem)"
      :edit-label="t('desktop.editItem')"
      :strong-glass="instance.id === 'widget-detail'"
      :z="instance.z"
      :viewport="windows.viewport"
      @move="windows.setRect(instance.id, $event)"
      @resize="windows.setRect(instance.id, $event)"
      @focus="windows.focus(instance.id)"
      @close="closeWindow(instance.id)"
      @toggle-fullscreen="windows.setFullscreen(instance.id, !instance.fullscreen)"
      @edit="editDetail"
    >
      <component
        v-if="registration"
        :is="registration.component"
        v-bind="registration.props?.(t, instance.payloadId)"
        @close="closeWindow(instance.id)"
      />
      <component
        :is="detail.component"
        v-else-if="instance.id === 'widget-detail' && detail && detailItem"
        :key="detailItem.id"
        :item="detailItem"
        :t="t"
        :language="settings.language"
        @edit="editDetail"
      />
      <WidgetConfigPanel
        v-else-if="instance.id === 'widget-config' && configItem"
        :key="configItem.id"
        :item="configItem"
        :t="t"
        @save="saveWidgetConfig"
      />
    </WindowFrame>
  </div>
</template>
