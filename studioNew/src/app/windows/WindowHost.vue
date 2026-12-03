<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue'
import { featureWindow } from '@/app/registry'
import type { DockEntry, DockPin, WindowOpenOptions, WindowView, WindowViewSource } from '@/contracts/windows'
import type { Translate } from '@/i18n'
import type { WindowPlacement, WindowRect } from '@/shared/windows/geometry'
import { useWindowsStore, type WindowInstance } from './windows'
import WindowDock from './WindowDock.vue'
import WindowFrame from './WindowFrame.vue'
import { useDockMotion } from './useDockMotion'
import StageRail from './StageRail.vue'
import { stageGeometry, stageGroupRect, stageThumbnailStyle, stageThumbnailSlots, stageWindowRects } from './stageGeometry'
import { useStageManager } from './useStageManager'
import { useStageDrag, type StageDragSource, type StageDrop } from './useStageDrag'

const props = defineProps<{
  t: Translate
  resolveWindow?: (window: WindowViewSource) => WindowView | undefined
  suspended?: boolean
  dockDisabled?: boolean
  dockPins?: readonly DockPin[]
  dockDropIndex?: number
  dockFaviconBaseUrl?: string
  suppressDockClick?: () => boolean
  stageEnabled?: boolean
  stageAutoHide?: boolean
}>()
const emit = defineEmits<{
  activatePin: [id: string, trigger: HTMLElement]
  dragPin: [id: string, event: PointerEvent]
  unpin: [id: string]
}>()
const windows = useWindowsStore()
const host = ref<HTMLElement | null>(null)
const motion = useDockMotion(host)
const stage = useStageManager(windows)
const railRevealed = ref(false)
const railScroll = ref(0)
const railEmphasis = ref<string>()
const bottomInset = ref(76)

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
  const instance = windows.get(id)
  if (instance && windows.stageMode && stage.canManage(instance)) stage.activate()
  if (!windows.stageMode && opening && payloadId && options?.modal === false && !dockBlocked.value) {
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
    const target = [nextTop && windows.isModal(nextTop) ? fallback : undefined, trigger, dockButton, fallback]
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
  if (!windows.stageMode) motion.minimize(id, entry.key, frameFor(id))
  windows.minimize(id)
  if (moveFocus) restoreAfterHide(undefined, id)
  return true
}

function minimizeDesktopWindows(): void {
  if (stageDrag.consumeClick()) return
  if (windows.stageMode) {
    stage.desktopShown.value = true
    return
  }
  let last: string | undefined
  for (const instance of windows.visible) {
    if (!windows.isModal(instance) && minimizeWindow(instance.id, false)) last = instance.id
  }
  if (last) restoreAfterHide(undefined, last)
}

function activateWindow(id: string): boolean {
  const instance = windows.get(id)
  if (!instance) return false
  if (!props.suspended && (!windows.activeModal || windows.activeModal.id === id)) {
    const useStage = windows.stageMode && stage.canManage(instance)
    const entry = !useStage && instance.minimized && !dockBlocked.value
      ? dockEntries.value.find((item) => item.windowId === id)
      : undefined
    if (useStage) stage.activate()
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
const dockZ = computed(() => renderedWindows.value.filter(({ instance }) => !windows.isModal(instance)).length * 3 + 1)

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
  if (blocked) {
    motion.cancelAll()
    stageDrag.cancel()
  }
})

// A desktop item may be removed or replaced while its window is open or minimized.
watch(renderedWindows, (entries) => {
  for (const { instance, view } of entries) {
    if (!windows.isModal(instance) && !view) closeWindow(instance.id)
  }
})

const geometry = computed(() => stageGeometry(windows.viewport, bottomInset.value))
const railVisible = computed(() => !props.stageAutoHide || railRevealed.value || stage.desktopShown.value || !!stageDrag.preview.value)
const groupLayouts = computed(() => new Map(stage.groups.value.map((group) => {
  const rectangles = stageWindowRects(group.windows.map(({ rect }) => rect), geometry.value.workspace)
  return [group.id, { rectangles, bounds: stageGroupRect(rectangles) }] as const
})))
const railSlots = computed(() => stageThumbnailSlots(
  stage.recentGroups.value.map((group) => groupLayouts.value.get(group.id)!.bounds), geometry.value, railScroll.value,
))
const railItems = computed(() => stage.recentGroups.value.map((group, index) => ({
  id: group.id,
  count: group.windows.length,
  icons: group.windows.map(({ id }) => renderedWindows.value.find((entry) => entry.instance.id === id)?.view?.dock?.icon ?? 'app-default'),
  slot: railSlots.value[index]!,
  title: group.windows.map(({ id, title }) =>
    renderedWindows.value.find((entry) => entry.instance.id === id)?.view?.title ?? title,
  ).join('、'),
})))

interface StagePresentation {
  rect: WindowRect
  preview: boolean
  style: CSSProperties
}

const presentations = computed(() => {
  const entries = new Map<string, StagePresentation>()
  const { rail } = geometry.value
  for (const group of stage.groups.value) {
    const { rectangles, bounds } = groupLayouts.value.get(group.id)!
    const preview = group.id !== stage.activeGroup.value?.id
    const index = stage.recentGroups.value.findIndex((item) => item.id === group.id)
    const slot = railSlots.value[index]
    const shown = !!slot && railVisible.value && slot.y + slot.height > rail.y && slot.y < rail.y + rail.height
    group.windows.forEach((window, windowIndex) => {
      const rect = rectangles[windowIndex]!
      entries.set(window.id, {
        rect, preview,
        style: preview && slot ? stageThumbnailStyle(rect, bounds, slot, shown, railEmphasis.value === group.id) : { transform: 'none', opacity: 1 },
      })
    })
  }
  return entries
})

const stageEntries = computed(() => renderedWindows.value.map((entry) => {
  const presentation = presentations.value.get(entry.instance.id)
  const drag = stageDrag.preview.value
  const dragged = !!drag && (drag.source.kind === 'window'
    ? drag.source.id === entry.instance.id
    : stage.groups.value.find((group) => group.id === drag.source.id)?.windows.some((window) => window.id === entry.instance.id))
  if (!presentation || !dragged || !drag) return { ...entry, presentation }
  return {
    ...entry,
    z: dockZ.value + 2,
    presentation: {
      ...presentation,
      style: {
        ...presentation.style,
        transform: `translate3d(${drag.dx}px, ${drag.dy}px, 0) ${presentation.style.transform === 'none' ? '' : presentation.style.transform}`,
        pointerEvents: 'none' as const,
        transition: 'none',
        opacity: 0.96,
      },
    },
  }
}))

function resolveStageDrop(source: StageDragSource, event: PointerEvent): StageDrop {
  if (dockBlocked.value || !windows.stageMode) return undefined
  const hit = document.elementFromPoint(event.clientX, event.clientY)
  const previewId = hit?.closest<HTMLElement>('[data-stage-group]')?.dataset.stageGroup
  if (previewId) return source.id === previewId ? undefined : { group: previewId }
  if (source.kind === 'window' && hit?.closest('[data-stage-rail]')) return { separate: true }

  const { workspace } = geometry.value
  const { clientX: x, clientY: y } = event
  if (source.kind === 'group' &&
      x >= workspace.x && x <= workspace.x + workspace.width &&
      y >= workspace.y && y <= workspace.y + workspace.height &&
      !hit?.closest('[data-window-dock], [data-control-center]')) {
    return stage.activeGroup.value ? { group: stage.activeGroup.value.id } : { workspace: true }
  }
  return undefined
}

function commitStageDrop(source: StageDragSource, drop: NonNullable<StageDrop>): void {
  const window = source.kind === 'window' ? windows.get(source.id) : undefined
  if ('separate' in drop) {
    const leader = window ? stage.separate(window) : undefined
    if (leader) activateWindow(leader.id)
    return
  }
  if ('workspace' in drop) {
    const sourceGroup = stage.groups.value.find((group) => group.id === source.id)
    if (sourceGroup) activateWindow(sourceGroup.leader.id)
    return
  }
  const target = stage.groups.value.find((group) => group.id === drop.group)
  if (!target) return
  const sourceGroup = stage.groups.value.find((group) => group.id === source.id)
  const participants = window ? [window] : sourceGroup ? stage.members(sourceGroup) : []
  stage.merge(participants, target)
  activateWindow(target.leader.id)
}

const stageDrag = useStageDrag(resolveStageDrop, commitStageDrop)
watch(() => !!props.stageEnabled, (enabled) => {
  motion.cancelAll()
  stageDrag.cancel()
  windows.stageMode = enabled
  if (!enabled) {
    for (const instance of windows.instances) {
      if (windows.isModal(instance) && instance.minimized) windows.activate(instance.id)
    }
  }
  railScroll.value = 0
  railRevealed.value = false
})
const stageDropGroup = computed(() => {
  const drop = stageDrag.target.value
  return drop && 'group' in drop ? drop.group : undefined
})

function grabStageGroup(id: string, event: PointerEvent): void {
  const entry = railItems.value.find((item) => item.id === id)
  if (entry && !dockBlocked.value) stageDrag.begin({ kind: 'group', id, title: entry.title }, event)
}

function grabStageWindow(instance: WindowInstance, event: PointerEvent): void {
  if (!dockBlocked.value && !presentations.value.get(instance.id)?.preview) {
    const title = renderedWindows.value.find(({ instance: window }) => window.id === instance.id)?.view?.title
    stageDrag.begin({ kind: 'window', id: instance.id, title: title ?? instance.title }, event)
    railRevealed.value = true
  }
}

function activateStageGroup(id: string, event?: MouseEvent): void {
  if (dockBlocked.value || (event?.detail !== 0 && stageDrag.consumeClick())) return
  const group = stage.groups.value.find((entry) => entry.id === id)
  if (group) activateWindow(group.leader.id)
}

function closeStageGroup(id: string): void {
  if (dockBlocked.value) return
  const group = stage.groups.value.find((entry) => entry.id === id)
  if (!group) return
  stageDrag.cancel()
  for (const instance of stage.members(group)) closeWindow(instance.id)
  const active = stage.activeGroup.value?.leader
  if (active) focusFrame(active.id, true)
  else host.value?.closest<HTMLElement>('[data-desktop-root]')?.focus({ preventScroll: true })
}

function groupFromKeyboard(id: string): void {
  if (dockBlocked.value || !stage.activeGroup.value) return
  commitStageDrop({ kind: 'group', id, title: '' }, { group: stage.activeGroup.value.id })
}

function featureView(id: string, payloadId?: string): WindowView | undefined {
  const entry = featureWindow(id)
  if (!entry) return undefined
  const key = typeof entry.titleKey === 'function' ? entry.titleKey(payloadId) : entry.titleKey
  const title = props.t(key)
  return {
    title,
    component: entry.component,
    props: entry.props?.(props.t, payloadId),
    dock: entry.stage && windows.stageMode ? { ...entry.stage, title } : undefined,
  }
}

function openFeatureWindow(id: string, payloadId?: string): boolean {
  const entry = featureWindow(id)
  if (!entry) return false
  const key = typeof entry.titleKey === 'function' ? entry.titleKey(payloadId) : entry.titleKey
  openWindow(id, props.t(key), entry.placement, payloadId, { stageKey: entry.stage?.key, stageManaged: !!entry.stage })
  return true
}

function measure(): void {
  motion.cancelAll()
  stageDrag.cancel()
  const desktop = host.value?.closest('[data-desktop-root]')
  const dock = host.value?.querySelector('[data-window-dock]')
  const bottom = desktop && dock ? dock.getBoundingClientRect().top : undefined
  bottomInset.value = bottom ? window.innerHeight - bottom + 12 : 76
  windows.setViewport({ width: window.innerWidth, height: window.innerHeight })
}

function onKeydown(event: KeyboardEvent): void {
  if (props.suspended || (props.dockDisabled && !windows.activeModal) || event.key !== 'Escape' ||
      event.defaultPrevented || event.isComposing) return
  const topmost = windows.visible.at(-1)
  if (topmost && (windows.isModal(topmost) || frameFor(topmost.id)?.contains(document.activeElement))) {
    event.preventDefault()
    closeWindow(topmost.id)
  }
}

onMounted(() => {
  windows.stageMode = !!props.stageEnabled
  measure()
  window.addEventListener('resize', measure)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  window.removeEventListener('keydown', onKeydown)
  windows.stageMode = false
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
      v-for="{ instance, view, z, presentation } in stageEntries"
      v-show="!instance.minimized || motion.departing.value.has(instance.id)"
      :key="instance.id"
      :id="instance.id"
      :title="view?.title ?? instance.title"
      :close-label="t('window.close')"
      :fullscreen-label="t(instance.fullscreen ? 'window.restore' : 'window.fullscreen')"
      :minimize-label="view?.dock ? t('window.minimize') : undefined"
      :window-id="instance.id"
      :rect="presentation?.rect ?? instance.rect"
      :stage-style="presentation?.style"
      :data-stage-view="presentation ? presentation.preview ? 'thumbnail' : 'workspace' : undefined"
      :aria-hidden="presentation?.preview ? true : undefined"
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
      :custom-enter-animation="!!view?.dock || !!presentation"
      :borderless="!!view?.dock"
      :modal="windows.isModal(instance)"
      :inert="presentation?.preview || instance.minimized || (windows.activeModal && windows.activeModal.id !== instance.id) ? '' : undefined"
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
      @stage-grab="grabStageWindow(instance, $event)"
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
    <StageRail
      v-if="windows.stageMode"
      :items="railItems"
      :geometry="geometry"
      :visible="railVisible"
      :disabled="dockBlocked"
      :dropping="stageDropGroup"
      :drag="stageDrag.preview.value"
      :style="{ zIndex: stageDrag.preview.value ? dockZ + 3 : dockZ - 1 }"
      :t="t"
      @reveal="railRevealed = $event"
      @scroll="railScroll = $event"
      @emphasis="railEmphasis = $event"
      @close="closeStageGroup"
      @activate="activateStageGroup"
      @grab="grabStageGroup"
      @group="groupFromKeyboard"
    />
    <WindowDock
      v-if="dockPins || dockEntries.length"
      :entries="dockEntries"
      :drop-index="dockDropIndex"
      :favicon-base-url="dockFaviconBaseUrl"
      :active-id="windows.stageMode && !windows.activeModal ? stage.activeGroup.value?.leader.id : windows.visible.at(-1)?.id"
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
