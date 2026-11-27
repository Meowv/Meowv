<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useWindowsStore } from '../stores/windows'
import { settingsWindowRect, authWindowRect, profileWindowRect } from '../engine/windowGeometry'
import { useSettingsStore } from '../stores/settings'
import { AuthModal } from '@/features/account'
import { ProfileModal } from '@/features/account'
import { useDesktopStore } from '../stores/desktop'
import WindowFrame from '../windows/WindowFrame.vue'
import { SettingsWindow } from '@/features/settings'
import { ExploreWindow } from '@/features/explore'
import ItToolsWindow from '../apps/it-tools/ItToolsWindow.vue'
import WidgetConfigPanel from '../widgets/WidgetConfigPanel.vue'
import type { DesktopItem, WidgetConfig } from '@/types/desktop'

/**
 * Window host.
 *
 * The single place that knows how a window id maps to a component. Frames, z-order and geometry come
 * from the windows store; each window's body is a plain component, so a dialog can be rendered in a
 * test without the host.
 *
 * Keyboard: `Escape` closes the topmost window — the same behaviour the original gave its floating
 * dialogs, and the only way to dismiss one without a pointer.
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

function measure(): void {
  windows.setViewport({ width: window.innerWidth, height: window.innerHeight })
}

function openAuth(tab: 'login' | 'register' | 'forgot' = 'login'): void {
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  windows.open(
    'auth',
    t(tab === 'login' ? 'auth.loginTab' : tab === 'register' ? 'auth.registerTab' : 'auth.forgotTitle'),
    authWindowRect(viewport),
    tab,
  )
}

function openProfile(): void {
  windows.open('profile', t('profile.title'), profileWindowRect({ width: window.innerWidth, height: window.innerHeight }))
}

function openExplore(): void {
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  const rect = settingsWindowRect(viewport)
  windows.open(
    'explore',
    t('explore.title'),
    {
      ...rect,
      width: Math.max(760, Math.min(rect.width, viewport.width - 96)),
      height: Math.round(Math.min(rect.height * 1.1, viewport.height - 96)),
    },
  )
}

function openSettings(): void {
  windows.open('settings', t('desktop.settings'), settingsWindowRect({ width: window.innerWidth, height: window.innerHeight }))
}

function openItTools(): void {
  const rect = settingsWindowRect({ width: window.innerWidth, height: window.innerHeight })
  windows.open('it-tools', t('widget.itTools'), { ...rect, width: Math.max(720, rect.width), height: Math.round(rect.height * 1.15) })
}

function openWidgetConfig(item: DesktopItem): void {
  const rect = settingsWindowRect({ width: window.innerWidth, height: window.innerHeight })
  windows.open(
    'widget-config',
    `${item.title} · ${t('widget.config.title')}`,
    { ...rect, width: 440, height: 520 },
    item.id,
  )
}

function saveWidgetConfig(itemId: string, config: WidgetConfig): void {
  desktop.saveSnapshot()
  desktop.updateItem(itemId, { widgetConfig: config })
  windows.close('widget-config')
}

function deleteWidget(itemId: string): void {
  desktop.saveSnapshot()
  desktop.removeItem(itemId)
  windows.close('widget-config')
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  const topmost = windows.visible.at(-1)
  if (topmost) windows.close(topmost.id)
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

defineExpose({ openSettings, openItTools, openWidgetConfig, openAuth, openProfile, openExplore })
</script>

<template>
  <div class="pointer-events-none fixed inset-0 z-[250]">
    <WindowFrame
      v-for="instance in windows.visible"
      :key="instance.id"
      :title="instance.title"
      :window-id="instance.id"
      :rect="instance.rect"
      :fullscreen="instance.fullscreen"
      :z="instance.z"
      :viewport="windows.viewport"
      @move="windows.setRect(instance.id, $event)"
      @resize="windows.setRect(instance.id, $event)"
      @focus="windows.focus(instance.id)"
      @close="windows.close(instance.id)"
      @toggle-fullscreen="windows.setFullscreen(instance.id, !instance.fullscreen)"
    >
      <AuthModal
        v-if="instance.id === 'auth'"
        :t="t"
        :initial-tab="(instance.payloadId as 'login' | 'register' | 'forgot' | undefined)"
        @close="windows.close('auth')"
      />
      <ProfileModal v-else-if="instance.id === 'profile'" :t="t" @close="windows.close('profile')" />
      <ExploreWindow v-else-if="instance.id === 'explore'" :t="t" @close="windows.close('explore')" />
      <SettingsWindow v-else-if="instance.id === 'settings'" />
      <ItToolsWindow v-else-if="instance.id === 'it-tools'" :t="t" />
      <WidgetConfigPanel
        v-else-if="instance.id === 'widget-config' && configItem"
        :item="configItem"
        :t="t"
        @save="saveWidgetConfig"
        @cancel="windows.close('widget-config')"
        @delete="deleteWidget"
      />
    </WindowFrame>
  </div>
</template>
