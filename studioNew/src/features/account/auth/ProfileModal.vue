<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuthStore } from '@/features/account/stores/auth'
import { useAvatarBlobUrl } from '@/features/account/auth/useAvatarBlobUrl'
import type { SessionInfo } from '@/core/api/types'

/**
 * Profile window.
 *
 * Covers profile, avatar, password change, session list and account deletion. Deletion asks for
 * the password and an explicit typed confirmation — the server also checks the password, so a
 * borrowed unlocked session cannot destroy the account.
 *
 * The avatar is loaded through `useAvatarBlobUrl`: the endpoint needs a Bearer header, so the
 * `<img>` uses a locally generated object URL rather than the authenticated remote URL.
 */

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{ (event: 'close'): void }>()

const auth = useAuthStore()
const { blobUrl: avatarBlobUrl } = useAvatarBlobUrl()

const tab = ref<'profile' | 'security' | 'sessions'>('profile')
const username = ref('')
const email = ref('')
const currentPassword = ref('')
const newPassword = ref('')
const deletePassword = ref('')
const confirmation = ref('')
const status = ref<string | null>(null)
const sessions = ref<SessionInfo[]>([])
const avatarError = ref<string | null>(null)
const confirmAvatarRemoval = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const profile = computed(() => auth.profile)

onMounted(async () => {
  username.value = profile.value?.username ?? ''
  email.value = profile.value?.email ?? ''
  sessions.value = await auth.listSessions()
})

async function saveProfile(): Promise<void> {
  status.value = null
  if (await auth.updateProfile({ username: username.value.trim(), email: email.value.trim() })) {
    status.value = props.t('profile.saved')
  }
}

async function resendVerification(): Promise<void> {
  const address = profile.value?.email
  if (!address) return
  status.value = null
  if (await auth.resendVerification(address)) {
    status.value = props.t('auth.resendSent')
  }
}

async function changePassword(): Promise<void> {
  status.value = null
  if (await auth.changePassword(currentPassword.value, newPassword.value)) {
    status.value = props.t('profile.passwordChanged')
    currentPassword.value = ''
    newPassword.value = ''
  }
}

async function uploadAvatar(event: Event): Promise<void> {
  avatarError.value = null
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || auth.busy) return
  confirmAvatarRemoval.value = false

  if (!file.type.startsWith('image/')) {
    avatarError.value = props.t('settings.wallpaper.notImage')
    return
  }
  if (file.size > 2 * 1024 * 1024) {
    avatarError.value = props.t('profile.avatarTooLarge')
    return
  }

  if (!await auth.uploadAvatar(file)) {
    avatarError.value = auth.lastError
  }
}

async function removeAvatar(): Promise<void> {
  if (auth.busy) return
  avatarError.value = null
  if (await auth.removeAvatar()) {
    confirmAvatarRemoval.value = false
    status.value = props.t('profile.avatarRemoved')
  } else {
    avatarError.value = auth.lastError
  }
}

async function deleteAccount(): Promise<void> {
  status.value = null
  if (confirmation.value.trim().toUpperCase() !== 'DELETE') {
    status.value = props.t('profile.confirmPhrase')
    return
  }
  if (await auth.deleteAccount(deletePassword.value)) {
    emit('close')
  }
}

async function revokeOthers(): Promise<void> {
  if (await auth.revokeOtherSessions()) {
    sessions.value = await auth.listSessions()
    status.value = props.t('profile.sessionsRevoked')
  }
}

async function signOut(): Promise<void> {
  await auth.logout()
  emit('close')
}
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-y-auto p-6 window-content sm:p-8">
    <div class="mb-6 flex flex-col items-center text-center">
      <button
        type="button"
        class="group relative mb-4 flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-gradient-to-tr from-[#72d565] to-[#24a148] text-[30px] font-bold text-black shadow-lg ring-4 ring-[#72d565]/20"
        :aria-label="t('profile.uploadAvatar')"
        @click="fileInput?.click()"
      >
        <img v-if="avatarBlobUrl" :src="avatarBlobUrl" alt="" class="h-full w-full object-cover" />
        <span v-else>{{ (profile?.username ?? '?').slice(0, 1).toUpperCase() }}</span>
        <span class="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition-all group-hover:bg-black/40 group-hover:opacity-100">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
        </span>
      </button>
      <p class="truncate text-2xl font-bold text-white">{{ profile?.username }}</p>
      <p class="mt-1 truncate text-[14px] text-white/50">{{ profile?.email }}</p>
      <span class="mt-2 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] text-white/45">{{ profile?.role }}</span>
    </div>

    <div class="mb-5 flex gap-1 rounded-full border border-white/10 bg-black/40 p-1 backdrop-blur-xl">
      <button
        v-for="entry in (['profile', 'security', 'sessions'] as const)"
        :key="entry"
        type="button"
        class="flex-1 rounded-full py-2 text-[12px] font-semibold transition-colors"
        :class="tab === entry ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'"
        @click="tab = entry"
      >
        {{ t(`profile.tab.${entry}`) }}
      </button>
    </div>

    <p v-if="status" class="mb-3 rounded-xl border border-[#72d565]/20 bg-[#72d565]/10 p-2.5 text-[12px] text-[#72d565]">
      {{ status }}
    </p>

    <div v-if="tab === 'profile'" class="flex flex-col gap-3">
      <label class="block">
        <span class="studio-section-label">{{ t('auth.username') }}</span>
        <input
          v-model="username"
          type="text"
          class="studio-input"
        />
      </label>

      <label class="block">
        <span class="studio-section-label">{{ t('auth.email') }}</span>
        <input
          v-model="email"
          type="email"
          class="studio-input"
        />
      </label>
      <button
        v-if="profile && !profile.email_verified"
        type="button"
        :disabled="auth.busy"
        class="self-start text-[12px] text-amber-200 underline disabled:opacity-50"
        @click="resendVerification"
      >
        {{ t('auth.resendVerification') }}
      </button>

      <div>
        <input ref="fileInput" type="file" accept="image/*" class="hidden" @change="uploadAvatar" />
        <button
          type="button"
          :disabled="auth.busy"
          class="studio-secondary-button"
          @click="fileInput?.click()"
        >
          {{ t('profile.uploadAvatar') }}
        </button>
        <button
          v-if="auth.avatarUrl && !confirmAvatarRemoval"
          type="button"
          :disabled="auth.busy"
          class="ml-2 text-[12px] text-red-300 underline"
          @click="confirmAvatarRemoval = true"
        >{{ t('profile.removeAvatar') }}</button>
        <div v-if="confirmAvatarRemoval" class="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
          <p>{{ t('profile.removeAvatarConfirm') }}</p>
          <button type="button" :disabled="auth.busy" class="text-red-300 underline" @click="removeAvatar">{{ t('common.confirm') }}</button>
          <button type="button" :disabled="auth.busy" @click="confirmAvatarRemoval = false">{{ t('common.cancel') }}</button>
        </div>
        <p v-if="avatarError" role="alert" class="mt-1 text-[11px] text-red-400">{{ avatarError }}</p>
      </div>

      <button
        type="button"
        :disabled="auth.busy"
        :aria-busy="auth.busy"
        class="studio-primary-button w-full"
        @click="saveProfile"
      >
        <span v-if="auth.busy" class="h-4 w-4 animate-spin rounded-full border-2 border-black/20 border-t-black/70" />
        {{ t('desktop.save') }}
      </button>

      <div class="mt-4 border-t border-white/10 pt-4">
        <p class="mb-2 text-[11px] text-white/40">{{ t('profile.dangerZone') }}</p>
        <input
          v-model="deletePassword"
          type="password"
          :placeholder="t('auth.password')"
          class="studio-input mb-2"
        />
        <input
          v-model="confirmation"
          type="text"
          :placeholder="t('profile.typeDelete')"
          class="studio-input mb-2"
        />
        <button
          type="button"
          :disabled="auth.busy"
          class="studio-danger-button w-full"
          @click="deleteAccount"
        >
          {{ t('profile.deleteAccount') }}
        </button>
      </div>
    </div>

    <div v-else-if="tab === 'security'" class="flex flex-col gap-3">
      <label class="block">
        <span class="studio-section-label">{{ t('auth.currentPassword') }}</span>
        <input
          v-model="currentPassword"
          type="password"
          autocomplete="current-password"
          class="studio-input"
        />
      </label>
      <label class="block">
        <span class="studio-section-label">{{ t('auth.newPassword') }}</span>
        <input
          v-model="newPassword"
          type="password"
          autocomplete="new-password"
          class="studio-input"
        />
      </label>
      <button
        type="button"
        :disabled="auth.busy"
        :aria-busy="auth.busy"
        class="studio-primary-button w-full"
        @click="changePassword"
      >
        <span v-if="auth.busy" class="h-4 w-4 animate-spin rounded-full border-2 border-black/20 border-t-black/70" />
        {{ t('profile.changePassword') }}
      </button>


      <div class="mt-4 border-t border-white/10 pt-4">
        <button
          type="button"
          class="studio-secondary-button w-full"
          @click="signOut"
        >
          {{ t('profile.signOut') }}
        </button>
      </div>
    </div>

    <div v-else class="flex flex-col gap-2">
      <div
        v-for="session in sessions"
        :key="session.id"
        class="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
      >
        <div class="min-w-0">
          <p class="text-[12px] text-white/80">
            {{ session.is_current ? t('profile.thisDevice') : session.user_agent || t('profile.unknownDevice') }}
          </p>
          <p class="text-[10px] tabular-nums text-white/30">{{ new Date(session.created_at).toLocaleString() }}</p>
        </div>
        <span
          v-if="session.is_current"
          class="shrink-0 rounded-full bg-[#72d565]/20 px-2 py-0.5 text-[10px] text-[#72d565]"
        >
          {{ t('profile.current') }}
        </span>
      </div>
      <button
        type="button"
        class="studio-secondary-button mt-2 w-full"
        @click="revokeOthers"
      >
        {{ t('profile.revokeOthers') }}
      </button>
    </div>
  </div>
</template>
