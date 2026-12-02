<script setup lang="ts">
import { ref } from 'vue'
import { useAuthStore } from '../stores/auth'
import { useEmailCode } from './useEmailCode'

const props = defineProps<{ t: (key: string, params?: Record<string, string | number>) => string }>()
const emit = defineEmits<{ close: [] }>()
const auth = useAuthStore()
const email = ref('')
const { challengeId, code, wait, seconds, canVerify, send, reset } = useEmailCode(() => auth.requestCode(email.value))

async function submit(): Promise<void> {
  if (!challengeId.value) await send()
  else if (canVerify.value && await auth.signIn(challengeId.value, code.value)) emit('close')
}
</script>

<template>
  <form class="flex flex-col gap-4 p-5" @submit.prevent="submit">
    <label class="flex flex-col gap-2">
      {{ props.t('auth.email') }}
      <input v-model="email" type="email" autocomplete="email" class="studio-input" required
        :disabled="auth.busy || !!challengeId" />
    </label>
    <template v-if="challengeId">
      <label class="flex flex-col gap-2">
        {{ props.t('auth.code') }}
        <input v-model.trim="code" type="text" inputmode="numeric" autocomplete="one-time-code"
          class="studio-input" maxlength="6" pattern="[0-9]{6}" required />
      </label>
      <p v-if="!seconds" class="text-sm text-white/60">{{ props.t('auth.codeExpired') }}</p>
      <div class="flex gap-3">
        <button type="button" class="studio-secondary-button" :disabled="auth.busy || wait > 0" @click="send">
          {{ wait ? props.t('auth.resendIn', { seconds: wait }) : props.t('auth.resendCode') }}
        </button>
        <button type="button" class="studio-secondary-button" :disabled="auth.busy" @click="reset">
          {{ props.t('auth.changeEmail') }}
        </button>
      </div>
    </template>
    <button type="submit" class="studio-primary-button" :disabled="auth.busy || (!!challengeId && !canVerify)">
      {{ props.t(auth.busy ? 'common.loading' : challengeId ? 'auth.loginTab' : 'auth.sendCode') }}
    </button>
  </form>
</template>
