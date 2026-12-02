<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useSettingsStore, LOCK_IDLE_OPTIONS, type LinkOpenMode } from '@/features/desktop/stores/settings'
import { useDesktopStore } from '@/features/desktop/stores/desktop'
import { importLegacyLayout, describeImport, type ImportResult } from '@/features/layout-sync/sync/migrate'
import { DEFAULTS } from './defaults'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'
import { canDisplayWallpaper, prepareLocalWallpaper, MAX_LOCAL_WALLPAPER_BYTES } from './wallpaper'
import { BOOT_RESULT_KEY } from '@/app/keys'
import LocalWallpaperFolder from './LocalWallpaperFolder.vue'
import WallpaperCatalog from './WallpaperCatalog.vue'
import {
  saveLocalWallpaper,
  removeLocalWallpaper,
  readLocalWallpaper,
  isLocalWallpaper,
  isCloudWallpaper,
  cacheCloudWallpaper,
  removeCloudWallpaperCache,
} from '@/features/providers/wallpaperStorage'
import { useWallpaperUrl } from '@/features/providers/useWallpaperUrl'
import { DEFAULT_WALLPAPER } from '@/features/desktop/data/defaultLayout'
import { useAuthStore } from '@/features/account'
import { ApiError, studioApi } from '@/core/api'
import { SUPPORTED_LOCALES } from '@/features/desktop/i18n/messages'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'

const settings = useSettingsStore()
const auth = useAuthStore()
const desktop = useDesktopStore()
const boot = inject(BOOT_RESULT_KEY)
const folderStorageKey = computed(() => boot?.scopeStorage.value?.keyOf('wallpaper-folder') ?? null)
const { url: wallpaperUrl, unavailable: wallpaperUnavailable, refresh: retryWallpaper } = useWallpaperUrl(
  () => settings.displayBackgroundImage,
  () => boot?.scopeStorage.value ?? null,
  DEFAULT_WALLPAPER,
)

const t = (key: string, params?: Record<string, string | number>) => settings.t(key, params)

const TABS = ['wallpaper', 'general', 'about'] as const
type Tab = (typeof TABS)[number]
const TAB_META: Record<Tab, { icon: string; label: string }> = {
  wallpaper: { icon: '🖼️', label: 'settings.tab.wallpaper' },
  general: { icon: '⚙️', label: 'settings.tab.general' },
  about: { icon: 'ℹ️', label: 'settings.tab.about' },
}
const tab = ref<Tab>('wallpaper')

// --- 壁纸 ------------------------------------------------------------
const customUrl = ref('')
const catalogOpen = ref(false)
const checkingWallpaper = ref(false)
const savingWallpaper = ref(false)
/** 未持久化的壁纸候选；应用时写入，取消时恢复已保存的图片。 */
const pendingWallpaper = ref<string | null>(null)
let pendingLocalReference: string | null = null
const confirmCloudRemoval = ref<string | null>(null)
const canUploadWallpaper = computed(() =>
  isLocalWallpaper(settings.backgroundImage) || settings.backgroundImage.startsWith('data:image/'),
)
const cloudWallpaper = computed(() => isCloudWallpaper(settings.backgroundImage))

const importInput = ref<HTMLInputElement | null>(null)
const importPreview = ref<ImportResult | null>(null)
let importRead = 0
let wallpaperRequest: AbortController | undefined

onBeforeUnmount(() => {
  importRead++
  wallpaperRequest?.abort()
  // 未应用就关闭选择器，会恢复已保存的壁纸。
  cancelWallpaperPreview()
  dismissToastKey('wallpaper')
})

function reportWallpaperUnavailable(cloud: boolean): void {
  showToast(t(cloud ? 'settings.wallpaper.cloud.unavailable' : 'settings.wallpaper.localUnavailable'), {
    kind: 'error',
    key: 'wallpaper',
    action: {
      label: t('common.retry'),
      // 状态未变化时 watch 不会重跑，这里补一次提示，保证重试也有反馈。
      run: () => void retryCurrentWallpaper().then(() => {
        if (wallpaperUnavailable.value) reportWallpaperUnavailable(cloudWallpaper.value)
      }),
    },
  })
}

// 壁纸长期不可用时给出可重试的提示；恢复后立即撤掉。
watch(
  [wallpaperUnavailable, cloudWallpaper],
  ([unavailable, cloud]) => {
    if (unavailable) reportWallpaperUnavailable(cloud)
    else dismissToastKey('wallpaper')
  },
  { immediate: true },
)

function startWallpaperChoice(): AbortSignal {
  wallpaperRequest?.abort()
  wallpaperRequest = new AbortController()
  dismissToastKey('wallpaper-error')
  dismissToastKey('cloud-message')
  confirmCloudRemoval.value = null
  checkingWallpaper.value = false
  return wallpaperRequest.signal
}

/** 暂存候选用于视觉预览；应用之前不写入任何内容。 */
function stageWallpaper(reference: string, localReference?: string): void {
  pendingWallpaper.value = reference
  pendingLocalReference = localReference ?? null
  settings.previewWallpaper(reference)
  dismissToastKey('wallpaper-error')
}

function cancelWallpaperPreview(): void {
  settings.clearWallpaperPreview()
  pendingWallpaper.value = null
  if (pendingLocalReference && boot?.scopeStorage.value) {
    void removeLocalWallpaper(boot.scopeStorage.value, pendingLocalReference).catch(() => {})
  }
  pendingLocalReference = null
  dismissToastKey('wallpaper-error')
}

async function applyWallpaperPreview(): Promise<void> {
  const reference = pendingWallpaper.value
  if (!reference) return
  const saved = await saveWallpaper(reference, startWallpaperChoice())
  if (!saved) return
  pendingWallpaper.value = null
  pendingLocalReference = null
  settings.clearWallpaperPreview()
}

async function saveWallpaper(url: string, signal: AbortSignal, alreadySynced = false): Promise<boolean> {
  if (signal.aborted) return false
  const scope = boot?.scopeStorage.value
  const previous = settings.backgroundImage
  savingWallpaper.value = true
  try {
    const saved = alreadySynced ? await settings.adoptCloudWallpaper(url) : await settings.setBackgroundImage(url)
    if (saved && scope && previous !== url) {
      void removeLocalWallpaper(scope, previous).catch(() => {})
      void removeCloudWallpaperCache(scope, previous).catch(() => {})
    }
    return saved
  } catch {
    if (!signal.aborted) showToast(t('settings.wallpaper.saveFailed'), { kind: 'error', key: 'wallpaper-error' })
    return false
  } finally {
    if (!signal.aborted) savingWallpaper.value = false
  }
}

async function validateAndSaveWallpaper(url: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return
  checkingWallpaper.value = true
  const usable = await canDisplayWallpaper(url, signal)
  if (signal.aborted) return
  checkingWallpaper.value = false
  if (!usable) {
    showToast(t('settings.wallpaper.loadFailed'), { kind: 'error', key: 'wallpaper-error' })
    return
  }
  await saveWallpaper(url, signal)
}

async function validateAndPreviewWallpaper(url: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return
  checkingWallpaper.value = true
  const usable = await canDisplayWallpaper(url, signal)
  if (signal.aborted) return
  checkingWallpaper.value = false
  if (!usable) {
    showToast(t('settings.wallpaper.loadFailed'), { kind: 'error', key: 'wallpaper-error' })
    return
  }
  stageWallpaper(url)
}

function chooseBuiltin(url: string): void {
  if (savingWallpaper.value) return
  stageWallpaper(url)
}

async function applyCustomUrl(): Promise<void> {
  const value = customUrl.value.trim()
  if (savingWallpaper.value || value === '') return
  const signal = startWallpaperChoice()
  if (!isAllowedLinkUrl(value)) {
    showToast(t('settings.wallpaper.urlInvalid'), { kind: 'error', key: 'wallpaper-error' })
    return
  }
  await validateAndPreviewWallpaper(value, signal)
}

async function onLocalFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await applyLocalFile(file)
}

async function applyLocalFile(file: File): Promise<void> {
  if (savingWallpaper.value) return
  const signal = startWallpaperChoice()

  if (!file.type.startsWith('image/') && !(file.type === '' && /\.(jpe?g|png|webp|gif|bmp|svg|avif)$/i.test(file.name))) {
    showToast(t('settings.wallpaper.notImage'), { kind: 'error', key: 'wallpaper-error' })
    return
  }
  if (file.size > MAX_LOCAL_WALLPAPER_BYTES) {
    showToast(t('settings.wallpaper.tooLarge'), { kind: 'error', key: 'wallpaper-error' })
    return
  }

  const scope = boot?.scopeStorage.value
  checkingWallpaper.value = true
  let reference: string | null = null
  try {
    const image = await prepareLocalWallpaper(file, signal)
    if (signal.aborted) return
    checkingWallpaper.value = false
    if (!image) {
      showToast(t('settings.wallpaper.loadFailed'), { kind: 'error', key: 'wallpaper-error' })
      return
    }
    savingWallpaper.value = true
    if (!scope) throw new Error('Wallpaper storage is unavailable')
    reference = await saveLocalWallpaper(scope, image)
    stageWallpaper(reference, reference)
  } catch {
    if (!signal.aborted) showToast(t('settings.wallpaper.saveFailed'), { kind: 'error', key: 'wallpaper-error' })
    if (scope && reference) await removeLocalWallpaper(scope, reference).catch(() => {})
  } finally {
    if (!signal.aborted) {
      checkingWallpaper.value = false
      savingWallpaper.value = false
    }
  }
}

async function uploadWallpaper(): Promise<void> {
  if (savingWallpaper.value || checkingWallpaper.value || !auth.isAuthenticated || !canUploadWallpaper.value) return
  const signal = startWallpaperChoice()
  const scope = boot?.scopeStorage.value
  const source = settings.backgroundImage
  savingWallpaper.value = true
  try {
    if (!scope) throw new Error('Wallpaper storage is unavailable')
    let image: Blob | null
    if (isLocalWallpaper(source)) image = await readLocalWallpaper(scope, source)
    else {
      const match = /^data:(image\/[^;,]+);base64,([\s\S]+)$/.exec(source)
      if (!match) throw new Error('Invalid local image')
      const bytes = Uint8Array.from(atob(match[2]!), (character) => character.charCodeAt(0))
      const file = new File([bytes], 'wallpaper', { type: match[1] })
      image = await prepareLocalWallpaper(file, signal)
    }
    if (signal.aborted) return
    if (!image || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(image.type)) {
      showToast(t('settings.wallpaper.cloud.unsupported'), { kind: 'error', key: 'wallpaper-error' })
      return
    }
    if (image.size > 5 * 1024 * 1024) {
      showToast(t('settings.wallpaper.cloud.tooLarge'), { kind: 'error', key: 'wallpaper-error' })
      return
    }
    await settings.queueCloudWallpaperMutation(async () => {
      if (signal.aborted || boot?.scopeStorage.value !== scope) return
      const result = await studioApi.user.uploadBackground(image, signal)
      if (signal.aborted) return
      if (!isCloudWallpaper(result.reference)) throw new Error('Invalid cloud wallpaper reference')
      await cacheCloudWallpaper(scope, result.reference, image).catch(() => {})
      if (await saveWallpaper(result.reference, signal, true) && !signal.aborted) {
        pendingWallpaper.value = null
        pendingLocalReference = null
        showToast(t('settings.wallpaper.cloud.saved'), { kind: 'success', key: 'cloud-message' })
      }
    })
  } catch {
    if (!signal.aborted) showToast(t('settings.wallpaper.cloud.failed'), { kind: 'error', key: 'wallpaper-error' })
  } finally {
    if (!signal.aborted) savingWallpaper.value = false
  }
}

async function removeCloudWallpaper(): Promise<void> {
  const selected = confirmCloudRemoval.value
  if (savingWallpaper.value || !auth.isAuthenticated || !selected || !isCloudWallpaper(selected)) return
  const signal = startWallpaperChoice()
  const scope = boot?.scopeStorage.value
  savingWallpaper.value = true
  try {
    await settings.queueCloudWallpaperMutation(async () => {
      if (signal.aborted || boot?.scopeStorage.value !== scope) return
      await studioApi.user.deleteBackground(selected.slice('cloud-wallpaper:'.length), signal)
      if (signal.aborted) return
      if (await saveWallpaper(DEFAULT_WALLPAPER, signal, true)) {
        pendingWallpaper.value = null
        pendingLocalReference = null
        if (!signal.aborted) showToast(t('settings.wallpaper.cloud.removed'), { kind: 'success', key: 'cloud-message' })
      }
    })
  } catch (error) {
    if (signal.aborted) return
    if (error instanceof ApiError && error.status === 409) {
      await settings.pullRemote(true)
      if (!signal.aborted) showToast(t('settings.wallpaper.cloud.conflict'), { kind: 'error', key: 'wallpaper-error' })
    } else {
      showToast(t('settings.wallpaper.cloud.failed'), { kind: 'error', key: 'wallpaper-error' })
    }
  } finally {
    if (!signal.aborted) savingWallpaper.value = false
  }
}

async function retryCurrentWallpaper(): Promise<void> {
  if (cloudWallpaper.value && auth.isAuthenticated) await settings.pullRemote()
  await retryWallpaper()
}

// --- 通用 --------------------------------------------------------------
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

// --- 备份 ---------------------------------------------------------------
function exportLayout(kind: 'layout' | 'before-import' = 'layout'): void {
  const payload = JSON.stringify({ layout: desktop.layout, exported_at: new Date().toISOString() }, null, 2)
  const blob = new Blob([payload], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `meowv-studio-${kind}-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

async function onImportFile(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return

  const read = ++importRead
  dismissToastKey('backup-summary')
  importPreview.value = null
  dismissToastKey('import-error')

  try {
    const text = await file.text()
    if (read !== importRead) return
    const parsed: unknown = JSON.parse(text)
    const result = importLegacyLayout(parsed)

    if (!result.ok || !result.layout) {
      const firstError = result.issues.find((issue) => issue.severity === 'error')
      showToast(firstError ? importIssueLabel(firstError) : t('import.failed'), { kind: 'error', key: 'import-error' })
      return
    }

    importPreview.value = result
  } catch {
    if (read === importRead) showToast(t('import.failed'), { kind: 'error', key: 'import-error' })
  } finally {
    // 允许重新选择同一个文件。
    if (read === importRead && importInput.value) importInput.value.value = ''
  }
}

function importIssueLabel(issue: ImportResult['issues'][number]): string {
  const key = `import.issue.${issue.code}`
  const reason = t(key)
  return t('import.issueAtPath', {
    path: issue.path,
    reason: reason === key ? t('import.issue.unknown') : reason,
  })
}

function applyImport(): void {
  const preview = importPreview.value
  if (!preview?.layout) return

  exportLayout('before-import')
  desktop.replaceLayout(preview.layout)
  showToast(describeImport(preview, t), { kind: 'success', key: 'backup-summary' })
  importPreview.value = null
}

function resetDesktop(): void {
  importRead++
  if (importInput.value) importInput.value.value = ''
  importPreview.value = null
  desktop.resetToDefault()
  showToast(t('settings.backup.resetDone'), { kind: 'success', key: 'backup-summary' })
  dismissToastKey('import-error')
}
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-hidden bg-gradient-to-br from-white/[0.02] to-transparent md:flex-row">
    <!-- 侧栏 -->
    <nav class="no-scrollbar flex w-full shrink-0 flex-row gap-2 overflow-x-auto border-b border-white/10 bg-black/20 px-3 py-2 md:w-[224px] md:flex-col md:border-b-0 md:border-r md:p-6">
      <button
        v-for="entry in TABS"
        :key="entry"
        type="button"
        class="flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-left text-[13px] font-semibold tracking-wide whitespace-nowrap transition-all md:w-full md:rounded-2xl md:py-3.5"
        :class="tab === entry ? 'bg-white/20 text-white shadow-md' : 'text-white/50 hover:bg-white/5 hover:text-white/80'"
        @click="tab = entry"
      >
        <span class="flex h-5 w-5 shrink-0 items-center justify-center">{{ TAB_META[entry].icon }}</span>
        <span>{{ t(TAB_META[entry].label) }}</span>
      </button>
    </nav>

    <div class="no-scrollbar min-h-0 min-w-0 flex-1 overflow-y-auto p-5 sm:p-6 md:p-8">
      <!-- 壁纸 -->
      <section v-if="tab === 'wallpaper'" class="space-y-4">
        <div>
          <h3 class="mb-2 text-lg font-bold text-white">{{ t('settings.wallpaper.current') }}</h3>
          <div class="aspect-video w-full max-w-md overflow-hidden rounded-xl border border-white/10 bg-cover bg-center shadow-lg transition-colors hover:border-white/30" :style="{ backgroundImage: `url(${wallpaperUrl})` }" />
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
              v-for="url in DEFAULTS.builtinWallpapers"
              :key="url"
              type="button"
              class="h-16 w-24 overflow-hidden rounded-xl border bg-cover bg-center shadow-md transition-all hover:scale-105 hover:shadow-lg"
              :class="settings.displayBackgroundImage === url ? 'border-[#72d565] ring-1 ring-[#72d565]/30' : 'border-white/10 hover:border-white/40'"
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
          <LocalWallpaperFolder :storage-key="folderStorageKey" :disabled="savingWallpaper" @select="applyLocalFile" />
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

        <section class="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-[12px] text-white/80">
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

        <div class="border-t border-white/10 pt-4">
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
            <p>{{ describeImport(importPreview, t) }}</p>
            <ul v-if="importPreview.issues.length" class="max-h-32 list-disc overflow-y-auto pl-4 text-white/65">
              <li v-for="(issue, index) in importPreview.issues" :key="index">{{ importIssueLabel(issue) }}</li>
            </ul>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="rounded-lg bg-white/15 px-3 py-1.5" @click="applyImport">
                {{ t('settings.backup.applyImport') }}
              </button>
              <button type="button" class="rounded-lg border border-white/15 px-3 py-1.5" @click="importPreview = null">
                {{ t('common.cancel') }}
              </button>
            </div>
          </section>
        </div>
      </section>

      <!-- 关于 -->
      <section v-else class="space-y-3 text-[12px] leading-relaxed text-white/60">
        <h3 class="text-[15px] font-semibold text-white">Meowv Studio</h3>
        <p>{{ t('settings.about.version') }} {{ DEFAULTS.version }}</p>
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
