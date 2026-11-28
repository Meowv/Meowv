<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/features/account/stores/auth'
import { accountT as t } from '@/features/account/i18n'

/**
 * `/verify-email?token=…` — the link the account service puts in verification email.
 *
 * Three states only: verifying, success, failure. No button that does nothing, no spinner left
 * running after the request settles.
 */

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const state = ref<'verifying' | 'success' | 'failed'>('verifying')
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))

async function verify(): Promise<void> {
  if (!token.value) {
    state.value = 'failed'
    return
  }
  state.value = (await auth.verifyEmail(token.value)) ? 'success' : 'failed'
}

onMounted(() => {
  void verify()
})
</script>

<template>
  <div class="flex h-full w-full items-center justify-center px-6">
    <div
      class="w-full max-w-[384px] rounded-[1.5rem] border border-white/10 bg-black/30 p-8 text-center shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl"
    >
      <template v-if="state === 'verifying'">
        <p class="text-[32px]">✉️</p>
        <p class="mt-3 text-[13px] text-white/60">{{ t('auth.verifying') }}</p>
      </template>

      <template v-else-if="state === 'success'">
        <p class="text-[32px] text-[#72d565]">✓</p>
        <p class="mt-3 text-[15px] font-semibold text-white">{{ t('auth.verified') }}</p>
        <p class="mt-1 text-[12px] text-white/45">{{ t('auth.verifiedHint') }}</p>
        <button
          type="button"
          class="mt-5 w-full rounded-xl border border-white/20 bg-white/10 py-2.5 text-[13px] font-bold text-white hover:bg-white/20"
          @click="router.replace('/')"
        >
          {{ t('auth.backToDesktop') }}
        </button>
      </template>

      <template v-else>
        <p class="text-[32px] text-red-400">!</p>
        <p class="mt-3 text-[15px] font-semibold text-white">{{ t('auth.verifyFailed') }}</p>
        <p class="mt-1 text-[12px] leading-relaxed text-white/45">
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
