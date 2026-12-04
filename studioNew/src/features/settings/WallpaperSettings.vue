<script setup lang="ts">
import { inject, ref } from 'vue'
import { ITEM_DISSOLVE } from '@/shared/composables/useItemDissolve'
import { usePreferencesStore } from '@/features/preferences'
import { useAuthStore } from '@/features/account'
import { BUILTIN_WALLPAPERS, LocalWallpaperFolder, WallpaperCatalog, useWallpaperSettings } from '@/features/wallpaper'
import type { Translate } from '@/i18n'

const { t } = defineProps<{ t: Translate }>()
const dissolve = inject(ITEM_DISSOLVE, null)
const wallpaperTile = ref<HTMLElement | null>(null)
const settings = usePreferencesStore()
const auth = useAuthStore()
const {
  folderStorageKey, wallpaperUrl, customUrl, catalogOpen, checkingWallpaper, savingWallpaper,
  pendingWallpaper, confirmCloudRemoval, canUploadWallpaper, cloudWallpaper,
  uploadWallpaper, removeCloudWallpaper, applyWallpaperPreview, cancelWallpaperPreview,
  chooseBuiltin, onLocalFile, applyLocalFile, applyCustomUrl, validateAndPreviewWallpaper,
  startWallpaperChoice,
} = useWallpaperSettings(settings, () => auth.isAuthenticated, t)

async function confirmWallpaperRemoval(): Promise<void> {
  const snapshot = dissolve?.capture(wallpaperTile.value)
  if (await removeCloudWallpaper()) dissolve?.playCaptured('wallpaper:cloud', snapshot)
}
</script>

<template>
<section class="space-y-4">
        <div>
          <h3 class="mb-2 desktop-content-title">{{ t('settings.wallpaper.current') }}</h3>
          <div ref="wallpaperTile" class="aspect-video w-full max-w-xl overflow-hidden rounded-xl border border-transparent bg-cover bg-center shadow-lg transition-colors" :style="{ backgroundImage: `url(${wallpaperUrl})` }" />
          <div class="mt-2 space-y-2 text-[11px] text-[var(--text-muted)]" data-wallpaper-cloud>
            <p v-if="canUploadWallpaper">{{ t(auth.isAuthenticated ? 'settings.wallpaper.cloud.localHint' : 'settings.wallpaper.cloud.loginHint') }}</p>
            <button v-if="canUploadWallpaper && auth.isAuthenticated" type="button" :disabled="savingWallpaper || checkingWallpaper" class="rounded-lg bg-[var(--studio-tile)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)]" data-cloud-upload @click="uploadWallpaper">
              {{ t('settings.wallpaper.cloud.upload') }}
            </button>
            <template v-if="cloudWallpaper && auth.isAuthenticated">
              <p>{{ t('settings.wallpaper.cloud.active') }}</p>
              <button v-if="!confirmCloudRemoval" type="button" :disabled="savingWallpaper" class="settings-destructive underline" data-cloud-delete @click="confirmCloudRemoval = settings.backgroundImage">{{ t('settings.wallpaper.cloud.delete') }}</button>
              <div v-else class="flex flex-wrap items-center gap-2" data-cloud-confirm>
                <p>{{ t('settings.wallpaper.cloud.deleteConfirm') }}</p>
                <button type="button" :disabled="savingWallpaper" class="studio-danger-button !min-h-8 !py-1" data-cloud-delete-confirm @click="confirmWallpaperRemoval">{{ t('common.confirm') }}</button>
                <button type="button" :disabled="savingWallpaper" @click="confirmCloudRemoval = null">{{ t('common.cancel') }}</button>
              </div>
            </template>
          </div>
        </div>

        <div
          v-if="pendingWallpaper"
          class="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--studio-accent)]/30 bg-[var(--studio-accent)]/[0.08] px-3 py-2 text-[12px] text-[var(--text-secondary)]"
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

        <div id="setting-wallpaper-builtin">
          <h3 class="mb-2 desktop-content-title">{{ t('settings.wallpaper.builtin') }}</h3>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="url in BUILTIN_WALLPAPERS"
              :key="url"
              type="button"
              class="h-16 w-24 overflow-hidden rounded-xl border bg-cover bg-center shadow-md transition-all hover:scale-105 hover:shadow-lg"
              :class="settings.displayBackgroundImage === url ? 'border-[var(--studio-accent)] ring-1 ring-[var(--studio-accent)]/30' : 'border-transparent'"
              :style="{ backgroundImage: `url(${url})` }"
              :aria-label="url"
              :disabled="savingWallpaper"
              @click="chooseBuiltin(url)"
            />
          </div>
        </div>

        <div id="setting-wallpaper-local">
          <h3 class="mb-2 desktop-content-title">{{ t('settings.wallpaper.local') }}</h3>
          <input
            type="file"
            accept="image/*"
            :disabled="savingWallpaper"
            class="block w-full text-[11px] text-[var(--text-muted)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--studio-tile)] file:px-3 file:py-1.5 file:text-[11px] file:text-[var(--text-secondary)]"
            @change="onLocalFile"
          />
        </div>

        <div>
          <LocalWallpaperFolder :t="t" :storage-key="folderStorageKey" :disabled="savingWallpaper" @select="applyLocalFile" />
        </div>

        <div>
          <h3 class="mb-2 desktop-content-title">{{ t('settings.wallpaper.url') }}</h3>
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
          <p v-if="checkingWallpaper" role="status" class="mt-1 text-[11px] text-[var(--text-muted)]">{{ t('common.loading') }}</p>
        </div>

        <section id="setting-wallpaper-catalog" class="rounded-xl border border-transparent bg-[var(--studio-tile)] p-3 text-[12px] text-[var(--text-secondary)]">
          <button type="button" :aria-expanded="catalogOpen" class="underline" @click="catalogOpen = !catalogOpen">
            {{ t('settings.wallpaper.catalog.title') }}
          </button>
          <WallpaperCatalog v-if="catalogOpen" :disabled="savingWallpaper || checkingWallpaper"
            :t="t" @apply="(url) => validateAndPreviewWallpaper(url, startWallpaperChoice())" />
        </section>
      </section>
</template>
