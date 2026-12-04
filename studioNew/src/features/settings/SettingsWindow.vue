<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore, useAvatarBlobUrl } from '@/features/account'
import { LOCK_IDLE_OPTIONS, THEME_COLORS, usePreferencesStore, type LinkOpenMode } from '@/features/preferences'
import { DOCK_MAGNIFICATION, DOCK_SIZE, MINIMIZE_EFFECTS, TITLE_DOUBLE_CLICK_ACTIONS, type DockPreferences } from '@/domain/dock'
import { StudioIcon } from '@/shared/icons'
import type { IconName } from '@/shared/icons/types'
import { showToast } from '@/shared/composables/useToast'
import SettingSwitch from '@/shared/ui/SettingSwitch.vue'
import { WINDOW_HEADER_TITLE } from '@/shared/windows/header'
import SettingsSelect from './SettingsSelect.vue'
import ProfileSettings from './ProfileSettings.vue'
import WallpaperSettings from './WallpaperSettings.vue'
import './settings.css'

const props = defineProps<{ destination?: string }>()
const emit = defineEmits<{ openAuth: [] }>()
const settings = usePreferencesStore()
const t = settings.t
const auth = useAuthStore()
const { blobUrl } = useAvatarBlobUrl()
const header = inject(WINDOW_HEADER_TITLE, ref(null))
const content = ref<HTMLElement>()
const tab = ref<Tab>('profile')

const NAV: { id: Exclude<Tab, 'profile'>; icon: IconName; label: string }[] = [
  { id: 'general', icon: 'gear', label: 'settings.tab.general' },
  { id: 'wallpaper', icon: 'image', label: 'settings.tab.wallpaper' },
  { id: 'dock', icon: 'dock', label: 'settings.tab.dock' },
  { id: 'stage', icon: 'stage', label: 'stage.manager' },
]
type Tab = 'profile' | 'general' | 'wallpaper' | 'dock' | 'stage'
const lockOptions = computed(() => LOCK_IDLE_OPTIONS.map(value => ({
  value,
  label: value ? t('settings.general.minutes', { count: value / 60 }) : t('settings.general.never'),
})))

const linkOptions = (['new-tab', 'same-tab'] as const satisfies readonly LinkOpenMode[])
  .map(value => ({ value, label: t('settings.general.linkOpenMode.' + value) }))

function pageLabel(page: Tab): string {
  return t(NAV.find(item => item.id === page)?.label ?? 'profile.title')
}

function navigate(page: Tab): void { tab.value = page }

watch(tab, () => { if (content.value) content.value.scrollTop = 0 })
watch(() => props.destination, value => { if (value?.startsWith('profile:')) navigate('profile') })
onBeforeUnmount(() => {
  cancelAnimationFrame(dockPreviewFrame)
  settings.previewDock(null)
})

function save(operation: () => Promise<unknown>): void {
  void operation().catch(() => showToast(t('desktop.saveFailed'), {
    kind: 'error', key: 'save-settings', action: { label: t('common.retry'), run: () => save(operation) },
  }))
}

function setDock<K extends keyof DockPreferences>(key: K, value: DockPreferences[K]): void {
  save(() => settings.setDock(key, value))
}

function rangeValue(event: Event): number { return Number((event.target as HTMLInputElement).value) }
let dockPreviewFrame = 0
function previewRange(key: 'dockSize' | 'dockMagnification', event: Event): void {
  const value = rangeValue(event)
  cancelAnimationFrame(dockPreviewFrame)
  dockPreviewFrame = requestAnimationFrame(() => settings.previewDock({ [key]: value }))
}
function saveRange(key: 'dockSize' | 'dockMagnification', event: Event): void {
  const value = rangeValue(event)
  cancelAnimationFrame(dockPreviewFrame)
  settings.previewDock({ [key]: value })
  save(async () => {
    try { await settings.setDock(key, value) } finally { settings.clearDockPreview(key, value) }
  })
}
</script>

<template>
  <Teleport v-if="header" :to="header">
    <div class="settings-header">
      <span class="truncate">{{ pageLabel(tab) }}</span>
    </div>
  </Teleport>
  <div class="settings-shell">
    <div class="settings-layout">
      <nav class="settings-nav" :aria-label="t('desktop.settings')">
        <div class="settings-nav-items">
          <button type="button" class="settings-nav-item settings-account-nav" :aria-current="tab === 'profile' ? 'page' : undefined" @click="navigate('profile')">
            <span class="settings-account-icon">
              <img v-if="blobUrl" :src="blobUrl" alt="" class="size-full rounded-full object-cover" />
              <span v-else-if="auth.profile">{{ auth.profile.email[0]?.toUpperCase() }}</span>
              <StudioIcon v-else name="user" variant="line" :size="21" />
            </span>
            <span class="min-w-0"><span class="block truncate">{{ auth.profile?.email ?? t('settings.profile.guest') }}</span>
              <small class="settings-account-caption">{{ t(auth.profile ? 'profile.title' : 'settings.profile.signInPrompt') }}</small></span>
          </button>
          <button v-for="page in NAV" :key="page.id" type="button" class="settings-nav-item"
            :aria-current="tab === page.id ? 'page' : undefined" @click="navigate(page.id)">
            <StudioIcon :name="page.icon" :size="23" /> <span>{{ t(page.label) }}</span>
          </button>
        </div>
      </nav>

      <div ref="content" class="settings-content studio-scrollbar" :data-settings-page="tab">
        <ProfileSettings v-if="tab === 'profile'" :t="t" :avatar="blobUrl" @open-auth="emit('openAuth')" />
        <WallpaperSettings v-else-if="tab === 'wallpaper'" :t="t" />
        <section v-else-if="tab === 'general'" class="space-y-6">
          <div class="space-y-2">
            <h2 class="settings-group-title">{{ t('common.language') }}</h2>
            <div class="settings-group">
              <div id="setting-general-language" class="settings-row"><span>{{ t('settings.general.language') }}</span><span class="text-white/65">{{ t('common.language.zh') }}</span></div>
              <div class="settings-row">
                <span>{{ t('settings.general.themeColor') }}</span>
                <div class="settings-theme-colors" role="group" :aria-label="t('settings.general.themeColor')">
                  <button v-for="(color, key) in THEME_COLORS" :key="key" type="button"
                    class="settings-theme-color" :style="{ '--swatch': color }"
                    :aria-label="t('settings.themeColor.' + key)" :title="t('settings.themeColor.' + key)"
                    :aria-pressed="settings.themeColor === key" @click="save(() => settings.setThemeColor(key))" />
                </div>
              </div>
            </div>
          </div>
          <div class="space-y-2">
            <h2 class="settings-group-title">{{ t('settings.general.desktop') }}</h2>
            <div class="settings-group">
              <div id="setting-general-lock" class="settings-row">
                <span>{{ t('settings.general.lockIdle') }}</span>
                <SettingsSelect :label="t('settings.general.lockIdle')" :value="settings.lockIdleTimeout"
                  :options="lockOptions" @change="value => save(() => settings.setLockIdleTimeout(value))" />
              </div>
              <div id="setting-general-links" class="settings-row">
                <span>{{ t('settings.general.linkOpenMode') }}</span>
                <SettingsSelect :label="t('settings.general.linkOpenMode')" :value="settings.linkOpenMode"
                  :options="linkOptions" @change="value => save(() => settings.setLinkOpenMode(value))" />
              </div>
            </div>
          </div>
        </section>
        <section v-else-if="tab === 'dock'" class="space-y-5">
          <div class="settings-group">
            <label id="setting-dock-size" class="settings-row">
              <span>{{ t('settings.dock.size') }}</span>
              <input type="range" :min="DOCK_SIZE.min" :max="DOCK_SIZE.max" :step="DOCK_SIZE.step" :value="settings.dock.dockSize" :aria-valuetext="`${settings.dock.dockSize} px`"
                @input="previewRange('dockSize', $event)" @change="saveRange('dockSize', $event)" />
            </label>
            <label id="setting-dock-magnification" class="settings-row">
              <span>{{ t('settings.dock.magnification') }}</span>
              <input type="range" :min="DOCK_MAGNIFICATION.min" :max="DOCK_MAGNIFICATION.max" :step="DOCK_MAGNIFICATION.step" :value="settings.dock.dockMagnification"
                :aria-valuetext="settings.dock.dockMagnification === 1 ? t('settings.dock.effect.off') : `${settings.dock.dockMagnification}×`"
                @input="previewRange('dockMagnification', $event)" @change="saveRange('dockMagnification', $event)" />
            </label>
          </div>
          <div class="space-y-2">
            <h2 class="settings-group-title">{{ t('settings.dock.windows') }}</h2>
            <div class="settings-group">
              <div id="setting-dock-minimize" class="settings-row">
                <span>{{ t('settings.dock.minimize') }}</span>
                <SettingsSelect :label="t('settings.dock.minimize')" :value="settings.dock.dockMinimizeEffect"
                  :options="MINIMIZE_EFFECTS.map(value => ({ value, label: t(`settings.dock.effect.${value}`) }))" @change="value => setDock('dockMinimizeEffect', value)" />
              </div>
              <div id="setting-dock-title" class="settings-row">
                <span>{{ t('settings.dock.titleAction') }}</span>
                <SettingsSelect :label="t('settings.dock.titleAction')" :value="settings.dock.titleDoubleClick"
                  :options="TITLE_DOUBLE_CLICK_ACTIONS.map(value => ({ value, label: t(`settings.dock.title.${value}`) }))" @change="value => setDock('titleDoubleClick', value)" />
              </div>
            </div>
          </div>
          <div class="space-y-2">
            <h2 class="settings-group-title">{{ t('settings.dock.behavior') }}</h2>
            <div class="settings-group">
              <SettingSwitch id="setting-dock-hide" :label="t('settings.dock.autoHide')" :checked="settings.dock.dockAutoHide" @change="setDock('dockAutoHide', $event)" />
              <SettingSwitch id="setting-dock-bounce" :label="t('settings.dock.bounce')" :checked="settings.dock.dockBounce" @change="setDock('dockBounce', $event)" />
              <SettingSwitch id="setting-dock-indicators" :label="t('settings.dock.indicators')" :checked="settings.dock.dockIndicators" @change="setDock('dockIndicators', $event)" />
            </div>
          </div>
        </section>
        <section v-else-if="tab === 'stage'" class="space-y-5">
          <div class="settings-stage-preview" :class="{ 'stage-on': settings.stageManager, 'stage-auto-hide': settings.stageAutoHide }" aria-hidden="true">
            <span><StudioIcon name="calendar" :size="22" /></span>
            <span><StudioIcon name="globe" :size="22" /></span>
            <span><StudioIcon name="gear" :size="34" /></span>
          </div>
          <div class="settings-group">
            <SettingSwitch id="setting-stage-enable" :label="t('stage.manager')" :checked="settings.stageManager"
              data-settings-stage-manager @change="value => save(() => settings.setStageManager(value))" />
            <SettingSwitch id="setting-stage-hide" :label="t('stage.autoHide')" :checked="settings.stageAutoHide" :disabled="!settings.stageManager"
              data-settings-stage-auto-hide @change="value => save(() => settings.setStageAutoHide(value))" />
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
