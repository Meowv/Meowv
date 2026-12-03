<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePreferencesStore, LOCK_IDLE_OPTIONS, type LinkOpenMode } from '@/features/preferences'
import { useDesktopStore } from '@/features/desktop'
import { useLayoutBackup } from '@/features/layout-sync'
import { BUILTIN_WALLPAPERS, LocalWallpaperFolder, WallpaperCatalog, useWallpaperSettings } from '@/features/wallpaper'
import { useAuthStore } from '@/features/account'
import { SUPPORTED_LOCALES, type Translate } from '@/i18n'
import SettingSwitch from '@/shared/ui/SettingSwitch.vue'
import { showToast } from '@/shared/composables/useToast'
import { StudioIcon } from '@/shared/icons'
import type { IconName } from '@/shared/icons/types'

const settings = usePreferencesStore()
const auth = useAuthStore()
const t: Translate = (key, params) => settings.t(key, params)
const {
  folderStorageKey, wallpaperUrl, customUrl, catalogOpen, checkingWallpaper, savingWallpaper,
  pendingWallpaper, confirmCloudRemoval, canUploadWallpaper, cloudWallpaper,
  uploadWallpaper, removeCloudWallpaper, applyWallpaperPreview, cancelWallpaperPreview,
  chooseBuiltin, onLocalFile, applyLocalFile, applyCustomUrl, validateAndPreviewWallpaper,
  startWallpaperChoice,
} = useWallpaperSettings(settings, () => auth.isAuthenticated, t)
const { importInput, importPreview, exportLayout, onImportFile, applyImport, resetDesktop } =
  useLayoutBackup(useDesktopStore(), t)

const APP_VERSION = '1.0.5'

const TABS = ['wallpaper', 'general', 'desktop', 'about'] as const
type Tab = (typeof TABS)[number]
const TAB_META: Record<Tab, { icon: IconName; label: string }> = {
  wallpaper: { icon: 'image', label: 'settings.tab.wallpaper' },
  general: { icon: 'gear', label: 'settings.tab.general' },
  desktop: { icon: 'layout', label: 'stage.settingsTab' },
  about: { icon: 'info', label: 'settings.tab.about' },
}
const tab = ref<Tab>('wallpaper')

const lockOptions = computed(() =>
  LOCK_IDLE_OPTIONS.map((seconds) => ({
    value: seconds,
    label: seconds === 0 ? t('settings.general.never') : t('settings.general.minutes', { count: Math.round(seconds / 60) }),
  })),
)

async function setLock(seconds: number): Promise<void> {
  await settings.setLockIdleTimeout(seconds)
}

async function setLinkMode(mode: LinkOpenMode): Promise<void> {
  await settings.setLinkOpenMode(mode)
}

function setStageOption(save: (value: boolean) => Promise<boolean>, value: boolean): void {
  void save(value).catch(() => showToast(t('desktop.saveFailed'), { kind: 'error' }))
}

</script>

<template>
  <div class="flex h-full w-full flex-col overflow-hidden bg-gradient-to-br from-white/[0.02] to-transparent md:flex-row">
    <!-- 侧栏 -->
    <nav class="no-scrollbar flex w-full shrink-0 flex-row gap-2 overflow-x-auto border-b border-transparent bg-black/20 px-3 py-2 md:w-[224px] md:flex-col md:border-b-0 md:border-r md:p-6">
      <button
        v-for="entry in TABS"
        :key="entry"
        type="button"
        class="flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-left text-[13px] font-semibold tracking-wide whitespace-nowrap transition-all md:w-full md:rounded-2xl md:py-3.5"
        :class="tab === entry ? 'bg-white/20 text-white shadow-md' : 'text-white/50 hover:bg-white/5 hover:text-white/80'"
        @click="tab = entry"
      >
        <StudioIcon :name="TAB_META[entry].icon" :size="20" />
        <span>{{ t(TAB_META[entry].label) }}</span>
      </button>
    </nav>

    <div class="no-scrollbar min-h-0 min-w-0 flex-1 overflow-y-auto p-5 sm:p-6 md:p-8">
      <!-- 壁纸 -->
      <section v-if="tab === 'wallpaper'" class="space-y-4">
        <div>
          <h3 class="mb-2 text-lg font-bold text-white">{{ t('settings.wallpaper.current') }}</h3>
          <div class="aspect-video w-full max-w-md overflow-hidden rounded-xl border border-transparent bg-cover bg-center shadow-lg transition-colors" :style="{ backgroundImage: `url(${wallpaperUrl})` }" />
          <div class="mt-2 space-y-2 text-[11px] text-white/55" data-wallpaper-cloud>
            <p v-if="canUploadWallpaper">{{ t(auth.isAuthenticated ? 'settings.wallpaper.cloud.localHint' : 'settings.wallpaper.cloud.loginHint') }}</p>
            <button v-if="canUploadWallpaper && auth.isAuthenticated" type="button" :disabled="savingWallpaper || checkingWallpaper" class="rounded-lg bg-white/10 px-3 py-1.5 text-[12px] text-white/80" data-cloud-upload @click="uploadWallpaper">
              {{ t('settings.wallpaper.cloud.upload') }}
            </button>
            <template v-if="cloudWallpaper && auth.isAuthenticated">
              <p>{{ t('settings.wallpaper.cloud.active') }}</p>
              <button v-if="!confirmCloudRemoval" type="button" :disabled="savingWallpaper" class="text-red-400 underline" data-cloud-delete @click="confirmCloudRemoval = settings.backgroundImage">{{ t('settings.wallpaper.cloud.delete') }}</button>
              <div v-else class="flex flex-wrap items-center gap-2" data-cloud-confirm>
                <p>{{ t('settings.wallpaper.cloud.deleteConfirm') }}</p>
                <button type="button" :disabled="savingWallpaper" class="rounded-lg bg-red-500/20 px-3 py-1.5 text-red-300" data-cloud-delete-confirm @click="removeCloudWallpaper">{{ t('common.confirm') }}</button>
                <button type="button" :disabled="savingWallpaper" @click="confirmCloudRemoval = null">{{ t('common.cancel') }}</button>
              </div>
            </template>
          </div>
        </div>

        <div
          v-if="pendingWallpaper"
          class="flex flex-wrap items-center gap-2 rounded-xl border border-[#72d565]/30 bg-[#72d565]/[0.08] px-3 py-2 text-[12px] text-white/80"
          data-wallpaper-preview-bar
          role="status"
        >
          <span>{{ t('settings.wallpaper.previewHint') }}</span>
          <button type="button" class="studio-primary-button !min-h-8 !py-1" :disabled="savingWallpaper" data-wallpaper-apply @click="applyWallpaperPreview">
            {{ t('settings.wallpaper.apply') }}
          </button>
          <button type="button" class="studio-secondary-button !min-h-8 !py-1" :disabled="savingWallpaper" data-wallpaper-cancel @click="cancelWallpaperPreview">
            {{ t('common.cancel') }}
          </button>
        </div>

        <div>
          <h3 class="mb-2 text-lg font-bold text-white">{{ t('settings.wallpaper.builtin') }}</h3>
          <div class="flex gap-2">
            <button
              v-for="url in BUILTIN_WALLPAPERS"
              :key="url"
              type="button"
              class="h-16 w-24 overflow-hidden rounded-xl border bg-cover bg-center shadow-md transition-all hover:scale-105 hover:shadow-lg"
              :class="settings.displayBackgroundImage === url ? 'border-[#72d565] ring-1 ring-[#72d565]/30' : 'border-transparent'"
              :style="{ backgroundImage: `url(${url})` }"
              :aria-label="url"
              :disabled="savingWallpaper"
              @click="chooseBuiltin(url)"
            />
          </div>
        </div>

        <div>
          <h3 class="mb-2 text-lg font-bold text-white">{{ t('settings.wallpaper.local') }}</h3>
          <input
            type="file"
            accept="image/*"
            :disabled="savingWallpaper"
            class="block w-full text-[11px] text-white/50 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-[11px] file:text-white/80"
            @change="onLocalFile"
          />
        </div>

        <div>
          <LocalWallpaperFolder :t="t" :storage-key="folderStorageKey" :disabled="savingWallpaper" @select="applyLocalFile" />
        </div>

        <div>
          <h3 class="mb-2 text-lg font-bold text-white">{{ t('settings.wallpaper.url') }}</h3>
          <div class="flex gap-2">
            <input
              v-model="customUrl"
              type="text"
              class="studio-input min-w-0 flex-1"
              placeholder="https://example.com/wallpaper.jpg"
            />
            <button type="button" :disabled="savingWallpaper" class="studio-secondary-button" @click="applyCustomUrl">
              {{ t('common.confirm') }}
            </button>
          </div>
          <p v-if="checkingWallpaper" role="status" class="mt-1 text-[11px] text-white/55">{{ t('common.loading') }}</p>
        </div>

        <section class="rounded-xl border border-transparent bg-white/[0.04] p-3 text-[12px] text-white/80">
          <button type="button" :aria-expanded="catalogOpen" class="underline" @click="catalogOpen = !catalogOpen">
            {{ t('settings.wallpaper.catalog.title') }}
          </button>
          <WallpaperCatalog v-if="catalogOpen" :disabled="savingWallpaper || checkingWallpaper"
            :t="t" @apply="(url) => validateAndPreviewWallpaper(url, startWallpaperChoice())" />
        </section>
      </section>

      <!-- 通用 -->
      <section v-else-if="tab === 'general'" class="space-y-5">
        <div>
          <h3 class="mb-2 text-xl font-bold text-white">{{ t('common.language') }}</h3>
          <div class="flex gap-2">
            <button
              v-for="locale in SUPPORTED_LOCALES"
              :key="locale"
              type="button"
              class="rounded-lg px-3 py-1.5 text-[12px] transition-colors"
              :class="settings.language === locale ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-white/55 hover:bg-white/[0.12]'"
              @click="settings.setLanguage(locale)"
            >
              {{ t(`common.language.${locale}`) }}
            </button>
          </div>
        </div>

        <div>
          <h3 class="mb-2 text-xl font-bold text-white">{{ t('settings.general.lockIdle') }}</h3>
          <select
            class="studio-input max-w-[280px]"
            :value="settings.lockIdleTimeout"
            @change="setLock(Number(($event.target as HTMLSelectElement).value))"
          >
            <option v-for="option in lockOptions" :key="option.value" :value="option.value" class="bg-[#1a1a2e]">
              {{ option.label }}
            </option>
          </select>
        </div>

        <div>
          <h3 class="mb-2 text-xl font-bold text-white">{{ t('settings.general.linkOpenMode') }}</h3>
          <div class="flex gap-2">
            <button
              v-for="mode in ['new-tab', 'same-tab'] as const"
              :key="mode"
              type="button"
              class="rounded-lg px-3 py-1.5 text-[12px] transition-colors"
              :class="settings.linkOpenMode === mode ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-white/55 hover:bg-white/[0.12]'"
              @click="setLinkMode(mode)"
            >
              {{ t(`settings.general.linkOpenMode.${mode}`) }}
            </button>
          </div>
        </div>

        <div class="border-t border-transparent pt-4">
          <h3 class="mb-2 text-xl font-bold text-white">{{ t('settings.backup.title') }}</h3>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="studio-primary-button" @click="exportLayout()">
              {{ t('settings.backup.export') }}
            </button>
            <input ref="importInput" type="file" accept="application/json,.json" class="hidden" @change="onImportFile" />
            <button type="button" class="studio-secondary-button" @click="importInput?.click()">
              {{ t('settings.backup.import') }}
            </button>
            <button type="button" class="studio-danger-button" @click="resetDesktop">
              {{ t('settings.backup.reset') }}
            </button>
          </div>
          <section v-if="importPreview" class="mt-3 space-y-2 rounded-xl bg-white/[0.06] p-3 text-[12px]" data-import-preview>
            <p>{{ t('settings.backup.preview') }}</p>
            <p>{{ t('import.summary.total', { count: importPreview.itemCount, pages: importPreview.layout.pages.length }) }}</p>

            <div class="flex flex-wrap gap-2">
              <button type="button" class="rounded-lg bg-white/15 px-3 py-1.5" @click="applyImport">
                {{ t('settings.backup.applyImport') }}
              </button>
              <button type="button" class="rounded-lg border border-transparent px-3 py-1.5" @click="importPreview = null">
                {{ t('common.cancel') }}
              </button>
            </div>
          </section>
        </div>
      </section>

      <!-- 关于 -->
      <section v-else-if="tab === 'desktop'" class="max-w-lg space-y-2">
        <SettingSwitch class="bg-white/[0.04]" :label="t('stage.manager')" :checked="settings.stageManager"
          data-settings-stage-manager @change="setStageOption(settings.setStageManager, $event)" />
        <SettingSwitch class="bg-white/[0.04]" :label="t('stage.autoHide')" :checked="settings.stageAutoHide"
          data-settings-stage-auto-hide @change="setStageOption(settings.setStageAutoHide, $event)" />
      </section>

      <section v-else class="space-y-3 text-[12px] leading-relaxed text-white/60">
        <h3 class="text-[15px] font-semibold text-white">Meowv Studio</h3>
        <p>{{ t('settings.about.version') }} {{ APP_VERSION }}</p>
        <p>{{ t('settings.about.license') }}</p>
        <p class="text-[11px] text-white/40">{{ t('settings.about.upstream') }}</p>
        <a
          href="https://github.com/meowv"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-block text-[12px] text-[#72d565] underline"
        >github.com/meowv</a>
      </section>
    </div>
  </div>
</template>
