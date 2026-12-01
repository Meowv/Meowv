<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useAuthStore } from '@/features/account/stores/auth'
import { registrationAvailable, registrationBlock } from '@/features/account/auth/capabilities'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'

/**
 * 登录窗口。
 *
 * 服务端通过 `/auth/config` 关闭注册时隐藏注册页，并直接展示原因，
 * 而不是留下一个不可能成功的表单。
 */

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
  /** 打开意图：部分调用方直接进入注册或找回密码。 */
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

function reportCapabilitiesUnavailable(): void {
  showToast(props.t('auth.configUnavailable'), {
    kind: 'warning',
    key: 'auth-capabilities',
    action: {
      label: props.t('common.retry'),
      // 状态未变化时 watch 不会重跑，这里补一次提示，保证重试也有反馈。
      run: () => void auth.fetchCapabilities().then(() => {
        if (auth.capabilitiesError) reportCapabilitiesUnavailable()
      }),
    },
  })
}

// 配置读取失败是可重试的持续状态，用固定 key 复用同一条提示。
watch(
  () => auth.capabilitiesError,
  (failed) => {
    if (failed) reportCapabilitiesUnavailable()
    else dismissToastKey('auth-capabilities')
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  dismissToastKey('auth-notice')
  dismissToastKey('auth-capabilities')
})

async function submit(): Promise<void> {
  dismissToastKey('auth-notice')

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
      showToast(props.t('auth.checkYourEmail'), { kind: 'success', key: 'auth-notice' })
      resendEmail.value = email.value.trim()
      identifier.value = email.value.trim()
      tab.value = 'login'
      return
    }
    emit('close')
    return
  }

  if (await auth.forgotPassword(email.value.trim())) {
    showToast(props.t('auth.resetSent'), { kind: 'success', key: 'auth-notice' })
  }
}

function openVerificationResend(): void {
  resendOpen.value = true
  if (identifier.value.includes('@')) resendEmail.value = identifier.value.trim()
}

async function resendVerification(): Promise<void> {
  dismissToastKey('auth-notice')
  if (await auth.resendVerification(resendEmail.value.trim())) {
    showToast(props.t('auth.resendSent'), { kind: 'success', key: 'auth-notice' })
  }
}
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-y-auto p-6 window-content sm:p-8">
    <div class="mb-6 flex justify-center">
      <div class="flex gap-1 rounded-full border border-white/10 bg-black/40 p-1 backdrop-blur-xl">
      <button
        type="button"
        class="rounded-full px-6 py-2 text-[13px] font-bold tracking-wide transition-all"
        :class="tab === 'login' ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'"
        @click="tab = 'login'"
      >
        {{ t('auth.loginTab') }}
      </button>
      <button
        v-if="canRegister"
        type="button"
        class="rounded-full px-6 py-2 text-[13px] font-bold tracking-wide transition-all"
        :class="tab === 'register' ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'"
        @click="tab = 'register'"
      >
        {{ t('auth.registerTab') }}
      </button>
      </div>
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
          <span class="studio-section-label">{{ t('auth.identifier') }}</span>
          <input
            v-model="identifier"
            type="text"
            autocomplete="username"
            class="studio-input"
            :placeholder="t('auth.identifier')"
          />
        </label>
      </template>

      <template v-else-if="tab === 'register'">
        <label class="block">
        <span class="studio-section-label">{{ t('auth.username') }}</span>
          <input
            v-model="username"
            type="text"
            autocomplete="username"
            class="studio-input"
          />
        </label>
        <label class="block">
          <span class="studio-section-label">{{ t('auth.email') }}</span>
          <input
            v-model="email"
            type="email"
            autocomplete="email"
            class="studio-input"
          />
        </label>
      </template>

      <template v-else>
        <label class="block">
          <span class="studio-section-label">{{ t('auth.email') }}</span>
          <input
            v-model="email"
            type="email"
            autocomplete="email"
            class="studio-input"
          />
        </label>
      </template>

      <label v-if="tab !== 'forgot'" class="block">
        <span class="studio-section-label">{{ t('auth.password') }}</span>
        <input
          v-model="password"
          type="password"
          :autocomplete="tab === 'login' ? 'current-password' : 'new-password'"
          class="studio-input"
        />
      </label>

      <label v-if="tab === 'register'" class="block">
        <span class="studio-section-label">{{ t('auth.confirmPassword') }}</span>
        <input
          v-model="confirmPassword"
          type="password"
          autocomplete="new-password"
          class="studio-input"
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

      <div v-if="tab === 'login'" class="rounded-xl border border-white/[0.08] bg-black/20 p-3">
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
              class="studio-input"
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


      <button
        type="submit"
        :disabled="auth.busy"
        :aria-busy="auth.busy"
        class="studio-secondary-button mt-1 w-full"
      >
        <span v-if="auth.busy" class="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
        {{ tab === 'login' ? t('auth.continue') : tab === 'register' ? t('auth.registerAction') : t('auth.resetAction') }}
      </button>
    </form>
  </div>
</template>
