<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/features/account/stores/auth'
import { accountT as t } from '@/features/account/i18n'

/**
 * `/reset-password?token=…` — the link the forgot-password flow mails out.
 *
 * The server consumes the token on success. Keep the form available for correctable input
 * and network failures, and ask the user to sign in with the new password after a reset.
 */

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const newPassword = ref('')
const confirmPassword = ref('')
const inputError = ref('')
const state = ref<'form' | 'submitting' | 'success' | 'failed'>('form')
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))

onMounted(() => {
  if (!token.value) state.value = 'failed'
})

async function submit(): Promise<void> {
  if (state.value !== 'form' || !token.value) return
  inputError.value = ''
  if (newPassword.value !== confirmPassword.value) {
    inputError.value = t('auth.passwordsDiffer')
    return
  }
  state.value = 'submitting'
  if (await auth.resetPassword(token.value, newPassword.value)) {
    newPassword.value = ''
    confirmPassword.value = ''
    state.value = 'success'
  } else {
    state.value = auth.lastErrorCode === 'invalid_token' ? 'failed' : 'form'
  }
}
</script>

<template>
  <div class="flex h-full w-full items-center justify-center px-6">
    <div class="w-full max-w-[384px] rounded-[1.5rem] border border-white/10 bg-black/30 p-8 backdrop-blur-xl">
      <template v-if="state === 'form' || state === 'submitting'">
        <h1 class="mb-5 text-[16px] font-semibold text-white">{{ t('auth.resetTitle') }}</h1>

        <form class="flex flex-col gap-3" @submit.prevent="submit">
          <label class="block">
            <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.newPassword') }}</span>
            <input
              v-model="newPassword"
              type="password"
              required
              autocomplete="new-password"
              class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white focus:border-white/50 focus:outline-none"
            />
          </label>
          <label class="block">
            <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.confirmPassword') }}</span>
            <input
              v-model="confirmPassword"
              type="password"
              required
              autocomplete="new-password"
              class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white focus:border-white/50 focus:outline-none"
            />
          </label>

          <p v-if="inputError || auth.lastError" role="alert" class="rounded-xl border border-red-500/20 bg-red-500/10 p-2.5 text-[12px] text-red-400">
            {{ inputError || auth.lastError }}
          </p>

          <button
            type="submit"
            :disabled="state === 'submitting'"
            class="mt-1 w-full rounded-xl border border-white/20 bg-white/10 py-2.5 text-[13px] font-bold text-white hover:bg-white/20 disabled:opacity-50"
          >
            {{ t('auth.resetPasswordAction') }}
          </button>
        </form>
      </template>

      <template v-else-if="state === 'success'">
        <p class="text-center text-[32px] text-[#72d565]">✓</p>
        <p class="mt-3 text-center text-[14px] font-semibold text-white">{{ t('auth.resetDone') }}</p>
        <button
          type="button"
          class="mt-5 w-full rounded-xl border border-white/20 bg-white/10 py-2.5 text-[13px] text-white hover:bg-white/20"
          @click="router.replace('/')"
        >
          {{ t('auth.backToDesktop') }}
        </button>
      </template>

      <template v-else>
        <p class="text-center text-[32px] text-red-400">!</p>
        <p class="mt-3 text-center text-[14px] font-semibold text-white">{{ t('auth.verifyFailed') }}</p>
        <p class="mt-1 text-center text-[12px] text-white/45">
          {{ (token && auth.lastError) || t('auth.invalidOrExpiredLink') }}
        </p>
        <button
          type="button"
          class="mt-5 w-full rounded-xl border border-white/20 bg-white/10 py-2.5 text-[13px] text-white hover:bg-white/20"
          @click="router.replace('/')"
        >
          {{ t('auth.backToDesktop') }}
        </button>
      </template>
    </div>
  </div>
</template>
