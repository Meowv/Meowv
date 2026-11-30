<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuthStore } from '@/features/account/stores/auth'
import { registrationAvailable, registrationBlock } from '@/features/account/auth/capabilities'

/**
 * Sign-in window.
 *
 * The register tab is hidden when `/auth/config` reports registration is closed, with the reason
 * shown in place of a form that could never succeed.
 */

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
  /** Opening intent: some callers land directly on registration or password recovery. */
  initialTab?: 'login' | 'register' | 'forgot'
}>()

const emit = defineEmits<{ (event: 'close'): void }>()

const auth = useAuthStore()

const tab = ref<'login' | 'register' | 'forgot'>(props.initialTab ?? 'login')
const identifier = ref('')
const username = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const notice = ref<string | null>(null)
const resendOpen = ref(false)
const resendEmail = ref('')

const canRegister = computed(() => registrationAvailable(auth.capabilities))

const registrationReason = computed(() => {
  const block = registrationBlock(auth.capabilities)
  if (block === 'closed') return props.t('auth.registrationClosed')
  if (block === 'mail') return props.t('auth.mailNotConfigured')
  return ''
})

onMounted(() => {
  void auth.fetchCapabilities()
})

async function submit(): Promise<void> {
  notice.value = null

  if (tab.value === 'login') {
    if (await auth.login(identifier.value.trim(), password.value)) {
      emit('close')
      return
    }
    if (auth.lastErrorCode === 'email_unverified') {
      openVerificationResend()
    }
    return
  }

  if (tab.value === 'register') {
    if (password.value !== confirmPassword.value) {
      auth.lastError = props.t('auth.passwordsDiffer')
      return
    }
    const outcome = await auth.register(username.value.trim(), email.value.trim(), password.value)
    if (!outcome) return

    if (outcome.requires_verification) {
      notice.value = props.t('auth.checkYourEmail')
      resendEmail.value = email.value.trim()
      identifier.value = email.value.trim()
      tab.value = 'login'
      return
    }
    emit('close')
    return
  }

  if (await auth.forgotPassword(email.value.trim())) {
    notice.value = props.t('auth.resetSent')
  }
}

function openVerificationResend(): void {
  resendOpen.value = true
  if (identifier.value.includes('@')) resendEmail.value = identifier.value.trim()
}

async function resendVerification(): Promise<void> {
  notice.value = null
  if (await auth.resendVerification(resendEmail.value.trim())) {
    notice.value = props.t('auth.resendSent')
  }
}
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-y-auto px-6 py-5 window-content">
    <p v-if="auth.capabilitiesError" role="status" class="mb-3 text-[12px] text-amber-300">
      {{ t('auth.configUnavailable') }}
      <button type="button" class="underline" @click="auth.fetchCapabilities()">{{ t('common.retry') }}</button>
    </p>
    <div class="mb-4 flex gap-1 rounded-xl bg-white/[0.05] p-1">
      <button
        type="button"
        class="flex-1 rounded-lg py-1.5 text-[12px] transition-colors"
        :class="tab === 'login' ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'"
        @click="tab = 'login'"
      >
        {{ t('auth.loginTab') }}
      </button>
      <button
        v-if="canRegister"
        type="button"
        class="flex-1 rounded-lg py-1.5 text-[12px] transition-colors"
        :class="tab === 'register' ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'"
        @click="tab = 'register'"
      >
        {{ t('auth.registerTab') }}
      </button>
    </div>

    <p
      v-if="registrationReason && tab === 'login'"
      class="mb-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-[11px] leading-relaxed text-white/45"
    >
      {{ registrationReason }}
    </p>

    <form class="flex flex-col gap-3" @submit.prevent="submit">
      <template v-if="tab === 'login'">
        <label class="block">
          <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.identifier') }}</span>
          <input
            v-model="identifier"
            type="text"
            autocomplete="username"
            class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white placeholder:text-white/30 focus:border-white/50 focus:outline-none"
            :placeholder="t('auth.identifier')"
          />
        </label>
      </template>

      <template v-else-if="tab === 'register'">
        <label class="block">
          <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.username') }}</span>
          <input
            v-model="username"
            type="text"
            autocomplete="username"
            class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white focus:border-white/50 focus:outline-none"
          />
        </label>
        <label class="block">
          <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.email') }}</span>
          <input
            v-model="email"
            type="email"
            autocomplete="email"
            class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white focus:border-white/50 focus:outline-none"
          />
        </label>
      </template>

      <template v-else>
        <label class="block">
          <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.email') }}</span>
          <input
            v-model="email"
            type="email"
            autocomplete="email"
            class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white focus:border-white/50 focus:outline-none"
          />
        </label>
      </template>

      <label v-if="tab !== 'forgot'" class="block">
        <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.password') }}</span>
        <input
          v-model="password"
          type="password"
          :autocomplete="tab === 'login' ? 'current-password' : 'new-password'"
          class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white focus:border-white/50 focus:outline-none"
        />
      </label>

      <label v-if="tab === 'register'" class="block">
        <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.confirmPassword') }}</span>
        <input
          v-model="confirmPassword"
          type="password"
          autocomplete="new-password"
          class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white focus:border-white/50 focus:outline-none"
        />
      </label>

      <button
        v-if="tab === 'login' || tab === 'register'"
        type="button"
        class="self-end text-[11px] text-white/45 hover:text-white/80"
        @click="tab = 'forgot'"
      >
        {{ t('auth.forgotTitle') }}?
      </button>

      <div v-if="tab === 'login'" class="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
        <button
          v-if="!resendOpen"
          type="button"
          class="text-[11px] text-white/45 hover:text-white/80"
          @click="openVerificationResend"
        >
          {{ t('auth.resendVerification') }}
        </button>
        <div v-else class="flex flex-col gap-2">
          <label class="block">
            <span class="mb-1 block text-[11px] text-white/45">{{ t('auth.email') }}</span>
            <input
              v-model="resendEmail"
              type="email"
              autocomplete="email"
              class="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-[14px] text-white focus:border-white/50 focus:outline-none"
            />
          </label>
          <button
            type="button"
            :disabled="auth.busy || !resendEmail.trim()"
            class="self-end text-[11px] text-white/70 underline disabled:opacity-50"
            @click="resendVerification"
          >
            {{ t('auth.resendVerification') }}
          </button>
        </div>
      </div>

      <p v-if="auth.lastError" class="rounded-xl border border-red-500/20 bg-red-500/10 p-2.5 text-[12px] text-red-400">
        {{ auth.lastError }}
      </p>
      <p
        v-if="notice"
        class="rounded-xl border border-[#72d565]/20 bg-[#72d565]/10 p-2.5 text-[12px] text-[#72d565]"
      >
        {{ notice }}
      </p>

      <button
        type="submit"
        :disabled="auth.busy"
        class="mt-1 w-full rounded-xl border border-white/20 bg-white/10 py-2.5 text-[13px] font-bold text-white shadow-lg transition-colors hover:bg-white/20 disabled:opacity-50"
      >
        {{ tab === 'login' ? t('auth.continue') : tab === 'register' ? t('auth.registerAction') : t('auth.resetAction') }}
      </button>
    </form>
  </div>
</template>
