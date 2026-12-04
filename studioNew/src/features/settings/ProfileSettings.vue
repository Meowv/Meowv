<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BOOT_RESULT_KEY } from '@/contracts/boot'
import { useAuthStore, useEmailCode } from '@/features/account'
import { useDesktopStore } from '@/features/desktop'
import { useLayoutBackup, useSyncStore } from '@/features/layout-sync'
import { usePreferencesStore } from '@/features/preferences'
import type { Translate } from '@/i18n'
import VerificationCodeInput from '@/shared/ui/VerificationCodeInput.vue'
import { UiIcon, type UiIconName } from '@/shared/icons'
import { requestConfirm } from '@/shared/composables/useConfirm'
import { ITEM_DISSOLVE } from '@/shared/composables/useItemDissolve'
import { showToast } from '@/shared/composables/useToast'

const { t } = defineProps<{ t: Translate; avatar?: string | null }>()
const emit = defineEmits<{ openAuth: [] }>()
const dissolve = inject(ITEM_DISSOLVE, null)
const profileAvatar = ref<HTMLElement | null>(null)
const auth = useAuthStore()
const desktop = useDesktopStore()
const sync = useSyncStore()
const settings = usePreferencesStore()
const boot = inject(BOOT_RESULT_KEY)
const { importInput, importPreview, exportLayout, onImportFile, applyImport } = useLayoutBackup(desktop, t)
const { challengeId, code, wait, seconds, canVerify, send, reset } = useEmailCode(auth.requestDeletionCode)
const avatarInput = ref<HTMLInputElement>()
const avatarMenu = ref<HTMLDetailsElement>()
const avatarBusy = ref(false)
const bringing = ref(false)
const deleting = ref(false)
const signingOut = ref(false)
const syncing = ref(false)
const profileSyncFailed = ref(false)
const online = ref(navigator.onLine)
const pending = computed(() => desktop.pendingSync || settings.preferencePending)
const syncStatus = computed(() => {
  if (!auth.isAuthenticated) return 'local'
  if (!online.value) return 'offline'
  if (sync.conflict || settings.preferenceConflict) return 'conflict'
  if (syncing.value || sync.status === 'syncing' || settings.preferenceSyncing) return 'syncing'
  if (sync.status === 'error' || settings.preferenceError || profileSyncFailed.value) return 'error'
  if (pending.value || sync.status === 'idle') return 'pending'
  return 'saved'
})

const syncIcons: Record<typeof syncStatus.value, UiIconName> = {
  local: 'system',
  offline: 'cloud-off',
  conflict: 'warning',
  syncing: 'refresh',
  error: 'cloud-off',
  pending: 'cloud',
  saved: 'cloud-check',
}

function onConnection(): void { online.value = navigator.onLine }
onMounted(() => {
  window.addEventListener('online', onConnection)
  window.addEventListener('offline', onConnection)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', onConnection)
  window.removeEventListener('offline', onConnection)
})

watch(() => auth.userId, () => {
  deleting.value = false
  profileSyncFailed.value = false
  reset()
})

async function syncNow(): Promise<boolean> {
  if (syncing.value) return false
  syncing.value = true
  try {
    const [layout, preferences, profile] = await Promise.all([sync.pull(), settings.pullRemote(), auth.refreshProfile()])
    profileSyncFailed.value = !profile
    return layout && preferences && profile
  } finally {
    syncing.value = false
  }
}

async function bringGuest(): Promise<void> {
  if (!boot || bringing.value) return
  bringing.value = true
  try { await boot.bringGuestLayout() } finally { bringing.value = false }
}

async function changeAvatar(file?: File): Promise<void> {
  const removal = !file && auth.profile?.hasCustomAvatar
    ? dissolve?.capture(profileAvatar.value, undefined, 'icon') : undefined
  if (avatarMenu.value) avatarMenu.value.open = false
  avatarBusy.value = true
  try {
    if (await auth.changeAvatar(file)) dissolve?.playCaptured('profile:avatar', removal)
  } finally {
    avatarBusy.value = false
  }
}

function pickAvatar(): void {
  if (avatarMenu.value) avatarMenu.value.open = false
  avatarInput.value?.click()
}

function upload(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0)
  input.value = ''
  if (file) void changeAvatar(file)
}

async function signOut(): Promise<void> {
  if (signingOut.value || auth.busy || syncing.value) return
  signingOut.value = true
  const user = auth.userId
  try {
    const safe = !pending.value || (await syncNow() && !pending.value)
    if (auth.userId !== user || !await requestConfirm({
      title: t('profile.signOut'),
      message: t(safe ? 'settings.profile.signOutConfirm' : 'settings.profile.signOutPending'),
      confirmLabel: t('profile.signOut'),
      cancelLabel: t('common.cancel'),
      tone: 'danger',
    })) return
    if (auth.userId === user && !await auth.signOut() && auth.lastError) {
      showToast(auth.lastError, { kind: 'error' })
    }
  } finally {
    signingOut.value = false
  }
}

async function deleteAccount(event: SubmitEvent): Promise<void> {
  if (!canVerify.value || auth.busy) return
  const snapshot = dissolve?.capture(event.submitter instanceof HTMLElement ? event.submitter : profileAvatar.value)
  if (await auth.deleteAccount(challengeId.value, code.value)) {
    dissolve?.playCaptured('profile:account', snapshot)
  }
}

watch(seconds, (remaining, previous) => {
  if (deleting.value && challengeId.value && remaining === 0 && previous > 0 && !auth.lastError) {
    showToast(t('auth.codeExpired'), { kind: 'warning', key: 'auth-error' })
  }
})
</script>

<template>
  <section class="space-y-6">
    <div v-if="auth.profile" class="flex min-w-0 items-center gap-4 py-3">
      <details id="setting-profile-avatar" ref="avatarMenu" class="relative shrink-0">
        <summary ref="profileAvatar" class="studio-control-glow group relative grid size-[72px] cursor-pointer list-none place-items-center rounded-full bg-[var(--studio-tile)] text-2xl font-semibold" :aria-label="t('profile.uploadAvatar')">
          <img v-if="avatar" :src="avatar" alt="" class="size-full rounded-full object-cover" />
          <span v-else>{{ auth.profile.email[0]?.toUpperCase() }}</span>
          <span v-if="avatarBusy" role="status" :aria-label="t('common.loading')" class="absolute inset-0 grid place-items-center rounded-full bg-[var(--studio-image-badge)]">
            <span class="size-5 rounded-full border-2 border-transparent border-t-[var(--studio-on-image)] motion-safe:animate-spin" />
          </span>
          <span v-else aria-hidden="true" class="settings-avatar-edit absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-open:opacity-100">
            <UiIcon name="avatar-edit" :size="16" />
          </span>
        </summary>
        <div class="context-menu-glass absolute top-full left-0 z-10 mt-2 grid w-max gap-1 rounded-xl p-2 text-sm shadow-xl">
          <button type="button" class="settings-action" :disabled="auth.busy" @click="pickAvatar">{{ t('profile.uploadAvatar') }}</button>
          <button v-if="auth.profile.hasCustomAvatar" type="button" class="settings-action" :disabled="auth.busy" @click="changeAvatar()">{{ t('profile.removeAvatar') }}</button>
        </div>
      </details>
      <div class="min-w-0">
        <h2 class="break-all text-lg font-semibold">{{ auth.profile.email }}</h2>
        <p class="mt-0.5 text-xs text-[var(--text-secondary)]">{{ t('settings.profile.account') }}</p>
      </div>
      <input ref="avatarInput" type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" @change="upload" />
    </div>
    <div v-else id="setting-profile-avatar" class="flex flex-col items-center gap-3 pt-8 pb-4 text-center">
      <span class="mb-2 grid size-[78px] place-items-center rounded-full bg-[var(--studio-tile)] text-[var(--text-secondary)]">
        <UiIcon name="user" :size="39" />
      </span>
      <h2 class="text-xl font-semibold">{{ t('settings.profile.signInPrompt') }}</h2>
      <p class="text-sm text-[var(--text-secondary)]">{{ t('settings.profile.signInHint') }}</p>
      <button type="button" class="studio-primary-button mt-2" @click="emit('openAuth')">{{ t('settings.profile.signIn') }}</button>
    </div>

    <div v-if="auth.profile" class="space-y-2">
      <h3 class="settings-group-title">{{ t('profile.title') }}</h3>
      <div class="settings-group">
        <button type="button" class="settings-row settings-link-row" :disabled="auth.busy" @click="pickAvatar">
          {{ t('profile.uploadAvatar') }} <UiIcon name="avatar-edit" :size="16" />
        </button>
        <div class="settings-row"><span>{{ t('auth.email') }}</span><span class="break-all text-[var(--text-secondary)]">{{ auth.profile.email }}</span></div>
      </div>
    </div>

    <div id="setting-profile-sync" class="space-y-2">
      <h3 class="settings-group-title">{{ t('settings.profile.sync') }}</h3>
      <div class="settings-group">
        <div class="settings-row">
          <span>{{ t('settings.profile.syncStatus') }}</span>
          <span class="flex items-center gap-2 text-right text-[var(--text-secondary)]" role="status">
            <UiIcon :name="syncIcons[syncStatus]" :size="16" :class="{ 'motion-safe:animate-spin': syncStatus === 'syncing' }" />
            {{ t(`settings.sync.${syncStatus}`) }}
          </span>
        </div>
        <button v-if="auth.profile" type="button" class="settings-row settings-link-row" :disabled="syncing || !online || auth.busy || signingOut" @click="syncNow">
          {{ t('sync.now') }} <UiIcon name="refresh" :size="16" />
        </button>
      </div>
    </div>

    <div id="setting-profile-backup" class="space-y-2">
      <h3 class="settings-group-title">{{ t('settings.backup.title') }}</h3>
      <div class="settings-group">
        <button type="button" class="settings-row settings-link-row" @click="exportLayout()">
          {{ t('settings.backup.export') }} <UiIcon name="backup" :size="16" />
        </button>
        <button type="button" class="settings-row settings-link-row" @click="importInput?.click()">
          {{ t('settings.backup.import') }} <UiIcon name="import" :size="16" />
        </button>
        <button v-if="auth.profile && boot?.guestLayout.value" type="button" class="settings-row settings-link-row" :disabled="bringing" @click="bringGuest">
          {{ t('sync.bringGuest') }} <UiIcon name="upload" :size="16" />
        </button>
        <input ref="importInput" type="file" accept="application/json,.json" hidden @change="onImportFile" />
      </div>
      <section v-if="importPreview" class="settings-group space-y-2 p-3 text-sm" data-import-preview>
        <h4>{{ t('settings.backup.preview') }}</h4>
        <p class="text-[var(--text-secondary)]">{{ t('import.summary.total', { count: importPreview.itemCount, pages: importPreview.layout.pages.length }) }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="studio-primary-button" @click="applyImport">{{ t('settings.backup.applyImport') }}</button>
          <button type="button" class="studio-secondary-button" @click="importPreview = null">{{ t('common.cancel') }}</button>
        </div>
      </section>
    </div>

    <div v-if="auth.profile" class="space-y-4 pb-1">
      <button type="button" class="settings-row settings-link-row settings-group settings-destructive" :disabled="auth.busy || signingOut || syncing" @click="signOut">
        {{ t('profile.signOut') }} <UiIcon name="logout" :size="16" />
      </button>
      <button v-if="!deleting" type="button" class="settings-action settings-destructive" @click="deleting = true">{{ t('profile.deleteAccount') }}</button>
      <form v-else class="settings-group flex flex-col items-start gap-3 p-3" @submit.prevent="deleteAccount">
        <p class="text-sm">{{ t('profile.deleteByCode') }}</p>
        <button type="button" class="studio-secondary-button" :disabled="auth.busy || wait > 0" @click="send">
          {{ wait ? t('auth.resendIn', { seconds: wait }) : t('auth.sendCode') }}
        </button>
        <VerificationCodeInput v-if="challengeId" :key="challengeId" v-model="code"
          :t="t" :disabled="auth.busy || !seconds" role="group" :aria-label="t('auth.code')" class="w-full" />
        <div class="flex flex-wrap gap-2">
          <button type="submit" class="studio-danger-button" :disabled="auth.busy || !canVerify">{{ t('profile.deleteAccount') }}</button>
          <button type="button" class="studio-secondary-button" @click="deleting = false; reset()">{{ t('common.cancel') }}</button>
        </div>
      </form>
    </div>
  </section>
</template>
