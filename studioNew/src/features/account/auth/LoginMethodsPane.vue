<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ApiError, studioApi, type LoginMethods, type LoginProvider } from '@/core/api'
import { useAuthStore } from '@/features/account/stores/auth'
import ExternalLoginButtons from './ExternalLoginButtons.vue'

defineProps<{ t: (key: string, params?: Record<string, string | number>) => string }>()
const auth = useAuthStore()
const methods = ref<LoginMethods | null>(null)
const requested = ref<LoginProvider | null>(null)
const loading = ref(false)
const removing = ref(false)
const error = ref('')
const status = ref('')
let controller = new AbortController()

const label: Record<LoginProvider, string> = { github: 'GitHub', google: 'Google', wechat: '微信 / WeChat' }

async function load(): Promise<void> {
  const signal = controller.signal
  loading.value = true
  error.value = ''
  try {
    const current = await studioApi.user.loginMethods(signal)
    if (!signal.aborted) methods.value = current
  } catch {
    if (!signal.aborted) error.value = 'profile.loginMethods.loadFailed'
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

async function unlink(): Promise<void> {
  const provider = requested.value
  if (!provider || removing.value) return
  const signal = controller.signal
  removing.value = true
  error.value = ''
  try {
    await studioApi.user.unlinkLoginMethod(provider, signal)
    if (signal.aborted) return
    if (methods.value) {
      methods.value = {
        ...methods.value,
        identities: methods.value.identities.filter(identity => identity.provider !== provider),
      }
    }
    requested.value = null
    status.value = 'profile.loginMethods.removed'
    await load()
  } catch (cause) {
    if (!signal.aborted) error.value = cause instanceof ApiError && cause.code === 'last_login_method'
      ? 'profile.loginMethods.passwordNeeded'
      : 'profile.loginMethods.removeFailed'
  } finally {
    if (!signal.aborted) removing.value = false
  }
}

watch(() => auth.userId, (userId) => {
  controller.abort()
  controller = new AbortController()
  methods.value = null
  requested.value = null
  loading.value = false
  removing.value = false
  error.value = ''
  status.value = ''
  if (userId) void load()
}, { immediate: true })
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <section data-login-methods class="mt-2 space-y-2 rounded-xl border border-white/10 p-3 text-[12px]">
    <h3 class="font-semibold text-white/80">{{ t('profile.loginMethods.title') }}</h3>
    <p v-if="loading" role="status" class="text-white/60">{{ t('common.loading') }}</p>
    <p v-if="error" role="alert" class="text-red-300">{{ t(error) }}</p>
    <p v-if="status" role="status" class="text-[#72d565]">{{ t(status) }}</p>
    <button v-if="!methods && error" type="button" class="text-white/75 underline" @click="load">{{ t('common.retry') }}</button>
    <template v-if="methods">
      <p class="text-white/65">{{ t(methods.passwordAvailable ? 'profile.loginMethods.passwordOn' : 'profile.loginMethods.passwordNeeded') }}</p>
      <ul v-if="methods.identities.length" class="space-y-1">
        <li v-for="identity in methods.identities" :key="identity.provider" class="flex items-center justify-between gap-3">
          <span class="text-white/80">{{ label[identity.provider] }}</span>
          <button type="button" :disabled="loading || removing || !methods.passwordAvailable"
            class="px-2 py-1 text-red-300 underline disabled:text-white/35" :data-unlink-provider="identity.provider"
            @click="requested = identity.provider; error = ''; status = ''"
          >{{ t('profile.loginMethods.unlink') }}</button>
        </li>
      </ul>
      <div v-if="requested" data-unlink-confirm class="space-y-1 rounded-lg bg-white/5 p-2">
        <p>{{ t('profile.loginMethods.confirm', { provider: label[requested] }) }}</p>
        <button type="button" :disabled="removing" class="px-2 py-1 text-red-300" @click="unlink">{{ t('common.confirm') }}</button>
        <button type="button" :disabled="removing" class="px-2 py-1 text-white/75" @click="requested = null">{{ t('common.cancel') }}</button>
      </div>
      <ExternalLoginButtons bind :linked="methods.identities.map(identity => identity.provider)" :t="t" />
    </template>
  </section>
</template>
