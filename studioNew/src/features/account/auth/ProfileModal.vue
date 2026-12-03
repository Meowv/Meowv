<script setup lang="ts">
import { inject, ref } from 'vue'
import { BOOT_RESULT_KEY } from '@/contracts/boot'
import { usePreferencesStore } from '@/features/preferences'
import { useSyncStore } from '@/features/layout-sync'
import { useAuthStore } from '../stores/auth'
import { useAvatarBlobUrl } from './useAvatarBlobUrl'
import { useEmailCode } from './useEmailCode'

const props = defineProps<{ t: (key: string, params?: Record<string, string | number>) => string }>()
const emit = defineEmits<{ close: [] }>()
const auth = useAuthStore()
const { blobUrl } = useAvatarBlobUrl()
const deleting = ref(false)
const boot = inject(BOOT_RESULT_KEY)
const sync = useSyncStore()
const settings = usePreferencesStore()
const bringing = ref(false)

async function bringGuest(): Promise<void> {
  if (!boot || bringing.value) return
  bringing.value = true
  try {
    await boot.bringGuestLayout()
  } finally {
    bringing.value = false
  }
}

function syncNow(): void {
  void sync.pull()
  void settings.pullRemote()
  void auth.refreshProfile()
}
const { challengeId, code, wait, seconds, canVerify, send, reset } = useEmailCode(auth.requestDeletionCode)

function upload(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0)
  input.value = ''
  if (file) void auth.changeAvatar(file)
}

async function signOut(): Promise<void> {
  if (await auth.signOut()) emit('close')
}

async function deleteAccount(): Promise<void> {
  if (canVerify.value && await auth.deleteAccount(challengeId.value, code.value)) emit('close')
}
</script>

<template>
  <div v-if="auth.profile" class="flex flex-col gap-4 p-5">
    <div class="flex items-center gap-3">
      <img v-if="blobUrl" :src="blobUrl" alt="" class="size-12 rounded-full object-cover" />
      <span v-else class="grid size-12 place-items-center rounded-full bg-white/10">{{ auth.profile.email[0]?.toUpperCase() }}</span>
      <span class="break-all">{{ auth.profile.email }}</span>
    </div>
    <div class="flex flex-wrap gap-2">
      <label class="studio-secondary-button cursor-pointer">
        {{ props.t('profile.uploadAvatar') }}
        <input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp,image/gif" :disabled="auth.busy" @change="upload" />
      </label>
      <button v-if="auth.profile.hasCustomAvatar" type="button" class="studio-secondary-button" :disabled="auth.busy" @click="auth.changeAvatar()">
        {{ props.t('profile.removeAvatar') }}
      </button>
      <button type="button" class="studio-secondary-button" :disabled="auth.busy" @click="signOut">{{ props.t('profile.signOut') }}</button>
    </div>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="studio-secondary-button" @click="syncNow">{{ props.t('sync.now') }}</button>
      <button v-if="boot?.guestLayout.value" type="button" class="studio-secondary-button"
        :disabled="bringing" @click="bringGuest">{{ props.t('sync.bringGuest') }}</button>
    </div>
    <button v-if="!deleting" type="button" class="studio-danger-button self-start" @click="deleting = true">{{ props.t('profile.deleteAccount') }}</button>
    <form v-else class="flex flex-col gap-3 border-t border-transparent pt-4" @submit.prevent="deleteAccount">
      <p class="text-sm">{{ props.t('profile.deleteByCode') }}</p>
      <button type="button" class="studio-secondary-button self-start" :disabled="auth.busy || wait > 0" @click="send">
        {{ wait ? props.t('auth.resendIn', { seconds: wait }) : props.t('auth.sendCode') }}
      </button>
      <input v-if="challengeId" v-model.trim="code" type="text" inputmode="numeric" autocomplete="one-time-code"
        maxlength="6" pattern="[0-9]{6}" :placeholder="props.t('auth.code')" :aria-label="props.t('auth.code')" class="studio-input" />
      <p v-if="challengeId && !seconds" class="text-sm">{{ props.t('auth.codeExpired') }}</p>
      <div class="flex gap-2">
        <button type="submit" class="studio-danger-button" :disabled="auth.busy || !canVerify">{{ props.t('profile.deleteAccount') }}</button>
        <button type="button" class="studio-secondary-button" @click="deleting = false; reset()">{{ props.t('common.cancel') }}</button>
      </div>
    </form>
  </div>
</template>
