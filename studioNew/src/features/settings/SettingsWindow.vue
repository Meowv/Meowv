<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore, useAvatarBlobUrl } from '@/features/account'
import { LOCK_IDLE_OPTIONS, usePreferencesStore, type LinkOpenMode } from '@/features/preferences'
import { MINIMIZE_EFFECTS, TITLE_DOUBLE_CLICK_ACTIONS, type DockPreferences, type MinimizeEffect, type TitleDoubleClick } from '@/domain/dock'
import { StudioIcon } from '@/shared/icons'
import type { IconName } from '@/shared/icons/types'
import { showToast } from '@/shared/composables/useToast'
import SettingSwitch from '@/shared/ui/SettingSwitch.vue'
import { WINDOW_HEADER_TITLE } from '@/shared/windows/header'
import { version } from '../../../package.json'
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
const query = ref('')
const history = ref<Tab[]>(['profile'])
const index = ref(0)
let highlighted: HTMLElement | undefined
let highlightTimer: ReturnType<typeof setTimeout> | undefined

const NAV: { id: Exclude<Tab, 'profile'>; icon: IconName; label: string }[] = [
  { id: 'general', icon: 'gear', label: 'settings.tab.general' },
  { id: 'wallpaper', icon: 'image', label: 'settings.tab.wallpaper' },
  { id: 'dock', icon: 'dock', label: 'settings.tab.dock' },
  { id: 'stage', icon: 'stage', label: 'stage.manager' },
  { id: 'about', icon: 'info', label: 'settings.tab.about' },
]
type Tab = 'profile' | 'general' | 'wallpaper' | 'dock' | 'stage' | 'about'
type SettingResult = { tab: Tab; label: string; target?: string; keywords?: string }
const SEARCH: SettingResult[] = [
  { tab: 'profile', label: 'profile.uploadAvatar', target: 'profile-avatar' },
  { tab: 'profile', label: 'settings.profile.sync', target: 'profile-sync' },
  { tab: 'profile', label: 'settings.backup.title', target: 'profile-backup', keywords: '恢复默认布局 导入 导出' },
  { tab: 'general', label: 'settings.general.language', target: 'general-language' },
  { tab: 'general', label: 'settings.general.lockIdle', target: 'general-lock' },
  { tab: 'general', label: 'settings.general.linkOpenMode', target: 'general-links' },
  { tab: 'wallpaper', label: 'settings.wallpaper.builtin', target: 'wallpaper-builtin' },
  { tab: 'wallpaper', label: 'settings.wallpaper.catalog.title', target: 'wallpaper-catalog', keywords: '在线' },
  { tab: 'wallpaper', label: 'settings.wallpaper.local', target: 'wallpaper-local', keywords: '文件夹 图片地址' },
  { tab: 'dock', label: 'settings.tab.dock', target: 'dock-size', keywords: 'Dock' },
  { tab: 'dock', label: 'settings.dock.magnification', target: 'dock-magnification' },
  { tab: 'dock', label: 'settings.dock.minimize', target: 'dock-minimize', keywords: '神奇效果 缩放效果' },
  { tab: 'dock', label: 'settings.dock.titleAction', target: 'dock-title', keywords: '双击 填充 缩放' },
  { tab: 'dock', label: 'settings.dock.autoHide', target: 'dock-hide' },
  { tab: 'dock', label: 'settings.dock.bounce', target: 'dock-bounce' },
  { tab: 'dock', label: 'settings.dock.indicators', target: 'dock-indicators' },
  { tab: 'stage', label: 'stage.manager', target: 'stage-enable', keywords: 'Stage Manager 前台调度' },
  { tab: 'stage', label: 'stage.autoHide', target: 'stage-hide' },
  { tab: 'about', label: 'settings.tab.about', keywords: '版本 GitHub 更新日志' },
]
const tab = computed(() => history.value[index.value] ?? 'profile')
const searching = computed(() => !!query.value.trim())
const results = computed(() => {
  const words = query.value.trim().toLowerCase().split(/\s+/)
  return SEARCH.filter(({ label, keywords }) => {
    const haystack = `${t(label)} ${keywords ?? ''}`.toLowerCase()
    return words.every(word => haystack.includes(word))
  })
})
const lockOptions = computed(() => LOCK_IDLE_OPTIONS.map(value => ({
  value,
  label: value ? t('settings.general.minutes', { count: value / 60 }) : t('settings.general.never'),
})))

function pageLabel(page: Tab): string {
  return t(NAV.find(item => item.id === page)?.label ?? 'profile.title')
}

function navigate(page: Tab, target?: string): void {
  query.value = ''
  highlighted?.classList.remove('settings-highlight')
  if (tab.value !== page) {
    history.value = [...history.value.slice(0, index.value + 1), page]
    index.value++
  }
  if (!target) return
  clearTimeout(highlightTimer)
  void nextTick(() => {
    const element = content.value?.querySelector<HTMLElement>(`#setting-${target}`)
    if (!element) return
    element.scrollIntoView?.({ block: 'nearest' })
    const control = element.matches('button, input, select, summary, a')
      ? element : element.querySelector<HTMLElement>('button, input:not([type="hidden"]), select, summary, a')
    if (!control) element.tabIndex = -1
    const focusTarget = control ?? element
    focusTarget.focus({ preventScroll: true })
    highlighted = element
    element.classList.add('settings-highlight')
    highlightTimer = setTimeout(() => element.classList.remove('settings-highlight'), 1600)
  })
}

function clearSearch(event: KeyboardEvent): void {
  if (!query.value) return
  event.stopPropagation()
  query.value = ''
}

function travel(direction: number): void {
  const next = index.value + direction
  if (next < 0 || next >= history.value.length) return
  index.value = next
  query.value = ''
  highlighted?.classList.remove('settings-highlight')
}

watch(tab, () => { if (content.value) content.value.scrollTop = 0 })
watch(() => props.destination, value => { if (value?.startsWith('profile:')) navigate('profile') })
onBeforeUnmount(() => {
  clearTimeout(highlightTimer)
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
function previewRange(key: 'dockSize' | 'dockMagnification', event: Event): void {
  settings.previewDock({ [key]: rangeValue(event) })
}
function saveRange(key: 'dockSize' | 'dockMagnification', event: Event): void {
  const value = rangeValue(event)
  save(async () => {
    try { await settings.setDock(key, value) } finally { settings.clearDockPreview(key, value) }
  })
}
</script>

<template>
  <Teleport v-if="header" :to="header">
    <div class="settings-header">
      <div class="settings-history" data-no-drag>
        <button type="button" :aria-label="t('settings.back')" :disabled="index === 0" @click="travel(-1)">
          <StudioIcon name="chevron-right" variant="line" :size="17" class="rotate-180" />
        </button>
        <button type="button" :aria-label="t('settings.forward')" :disabled="index >= history.length - 1" @click="travel(1)">
          <StudioIcon name="chevron-right" variant="line" :size="17" />
        </button>
      </div>
      <span class="truncate">{{ pageLabel(tab) }}</span>
    </div>
  </Teleport>
  <div class="settings-shell">
    <div class="settings-layout">
      <nav class="settings-nav" :aria-label="t('desktop.settings')">
        <label class="settings-search">
          <StudioIcon name="search" variant="line" :size="16" />
          <input v-model="query" type="search" :placeholder="t('settings.search')" :aria-label="t('settings.search')"
            @keydown.esc="clearSearch"
            @keydown.enter.prevent="results[0] && searching && navigate(results[0].tab, results[0].target)" />
        </label>
        <div v-if="searching" class="settings-results">
          <button v-for="result in results" :key="result.label" type="button" class="settings-nav-item settings-result"
            @click="navigate(result.tab, result.target)">
            <span class="truncate">{{ t(result.label) }}</span>
            <small>{{ pageLabel(result.tab) }}</small>
          </button>
          <p v-if="!results.length" class="p-2 text-xs text-white/65" role="status">{{ t('settings.searchEmpty') }}</p>
        </div>
        <div v-else class="settings-nav-items">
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

      <div ref="content" class="settings-content" :data-settings-page="tab">
        <ProfileSettings v-if="tab === 'profile'" :t="t" :avatar="blobUrl" @open-auth="emit('openAuth')" />
        <WallpaperSettings v-else-if="tab === 'wallpaper'" :t="t" />
        <section v-else-if="tab === 'general'" class="space-y-6">
          <div class="space-y-2">
            <h2 class="settings-group-title">{{ t('common.language') }}</h2>
            <div class="settings-group">
              <div id="setting-general-language" class="settings-row"><span>{{ t('settings.general.language') }}</span><span class="text-white/65">{{ t('common.language.zh') }}</span></div>
            </div>
          </div>
          <div class="space-y-2">
            <h2 class="settings-group-title">{{ t('settings.general.desktop') }}</h2>
            <div class="settings-group">
              <label id="setting-general-lock" class="settings-row">
                <span>{{ t('settings.general.lockIdle') }}</span>
                <select class="settings-select" :value="settings.lockIdleTimeout" @change="save(() => settings.setLockIdleTimeout(Number(($event.target as HTMLSelectElement).value)))">
                  <option v-for="option in lockOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                </select>
              </label>
              <label id="setting-general-links" class="settings-row">
                <span>{{ t('settings.general.linkOpenMode') }}</span>
                <select class="settings-select" :value="settings.linkOpenMode" @change="save(() => settings.setLinkOpenMode(($event.target as HTMLSelectElement).value as LinkOpenMode))">
                  <option v-for="mode in ['new-tab', 'same-tab']" :key="mode" :value="mode">{{ t(`settings.general.linkOpenMode.${mode}`) }}</option>
                </select>
              </label>
            </div>
          </div>
        </section>
        <section v-else-if="tab === 'dock'" class="space-y-5">
          <div class="settings-group">
            <label id="setting-dock-size" class="settings-row">
              <span>{{ t('settings.dock.size') }}</span>
              <input type="range" min="32" max="80" step="2" :value="settings.dock.dockSize" :aria-valuetext="`${settings.dock.dockSize} px`"
                @input="previewRange('dockSize', $event)" @change="saveRange('dockSize', $event)" />
            </label>
            <label id="setting-dock-magnification" class="settings-row">
              <span>{{ t('settings.dock.magnification') }}</span>
              <input type="range" min="1" max="2" step="0.1" :value="settings.dock.dockMagnification"
                :aria-valuetext="settings.dock.dockMagnification === 1 ? t('settings.dock.effect.off') : `${settings.dock.dockMagnification}×`"
                @input="previewRange('dockMagnification', $event)" @change="saveRange('dockMagnification', $event)" />
            </label>
          </div>
          <div class="settings-dock-preview" :style="{ '--preview-size': `${settings.dock.dockSize * 0.72}px`, '--preview-scale': settings.dock.dockMagnification, '--preview-neighbor': 1 + (settings.dock.dockMagnification - 1) * 0.42 }" aria-hidden="true">
            <div>
              <span v-for="icon in (['globe', 'calendar', 'clock', 'gear'] as const)" :key="icon"><StudioIcon :name="icon" size="100%" /></span>
            </div>
          </div>
          <div class="space-y-2">
            <h2 class="settings-group-title">{{ t('settings.dock.windows') }}</h2>
            <div class="settings-group">
              <label id="setting-dock-minimize" class="settings-row"><span>{{ t('settings.dock.minimize') }}</span>
                <select class="settings-select" :value="settings.dock.dockMinimizeEffect" @change="setDock('dockMinimizeEffect', ($event.target as HTMLSelectElement).value as MinimizeEffect)">
                  <option v-for="effect in MINIMIZE_EFFECTS" :key="effect" :value="effect">{{ t(`settings.dock.effect.${effect}`) }}</option>
                </select>
              </label>
              <label id="setting-dock-title" class="settings-row"><span>{{ t('settings.dock.titleAction') }}</span>
                <select class="settings-select" :value="settings.dock.titleDoubleClick" @change="setDock('titleDoubleClick', ($event.target as HTMLSelectElement).value as TitleDoubleClick)">
                  <option v-for="action in TITLE_DOUBLE_CLICK_ACTIONS" :key="action" :value="action">{{ t(`settings.dock.title.${action}`) }}</option>
                </select>
              </label>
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
          <p class="px-1 text-sm text-white/65">{{ t('settings.stage.description') }}</p>
        </section>
        <section v-else class="space-y-6">
          <div class="grid justify-items-center gap-2 pt-8 pb-4 text-center">
            <StudioIcon name="gear" :size="72" class="mb-2" />
            <h2 class="text-xl font-semibold">Meowv Studio</h2>
            <p class="text-sm text-white/65">{{ t('settings.about.description') }}</p>
            <p class="text-xs text-white/65">{{ t('settings.about.version') }} {{ version }}</p>
          </div>
          <div class="settings-group">
            <a v-for="link in [{ label: 'settings.about.website', url: 'https://meowv.com' }, { label: 'GitHub', url: 'https://github.com/Meowv/meowv.com' }, { label: 'settings.about.releases', url: 'https://github.com/Meowv/meowv.com/releases' }]"
              :key="link.url" :href="link.url" target="_blank" rel="noopener noreferrer" class="settings-row settings-link-row">
              {{ link.label === 'GitHub' ? link.label : t(link.label) }} <StudioIcon name="chevron-right" variant="line" :size="15" />
            </a>
          </div>
          <p class="text-center text-xs text-white/55">{{ t('settings.about.license') }}</p>
        </section>
      </div>
    </div>
  </div>
</template>
