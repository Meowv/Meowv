<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError, studioApi } from '@/core/api'
import { useAuthStore } from '@/features/account/stores/auth'
import { accountT as t } from '@/features/account/i18n'
import { takeExternalAuthorization } from '@/features/account/auth/externalAuthorization'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const controller = new AbortController()
const message = ref('auth.external.processing')

onMounted(async () => {
  const pending = takeExternalAuthorization(route.query.state)
  void router.replace({ query: {} })
  if (!pending) {
    message.value = 'auth.external.expired'
    return
  }
  try {
    if (pending.bind) {
      await studioApi.auth.completeExternalBinding(pending.state, pending.proof, controller.signal)
      if (!controller.signal.aborted) message.value = 'auth.external.linked'
    } else {
      if (auth.isAuthenticated) throw new Error('Another session is already active')
      const session = await studioApi.auth.completeExternal(pending.state, pending.proof, controller.signal)
      if (controller.signal.aborted) return
      if (!auth.acceptExternalSession(session)) throw new Error('Another session is already active')
      // Scope hydration may unmount this page after sign-in. Start navigation in the same tick.
      void router.replace('/')
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      const code = error instanceof ApiError ? error.code : null
      if (code === 'oauth_cancelled') message.value = 'auth.external.cancelled'
      else if (code === 'conflict') message.value = 'auth.external.exists'
      else if (code === 'oauth_email_required' || code === 'registration_disabled') message.value = 'auth.external.signInThenLink'
      else message.value = 'auth.external.failed'
    }
  }
})
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <section class="mx-auto mt-10 max-w-md space-y-3 rounded-xl border border-white/10 bg-black/35 p-5 text-sm text-white" data-oauth-return>
    <p role="status">{{ t(message) }}</p>
    <RouterLink to="/" class="underline">{{ t('auth.backToDesktop') }}</RouterLink>
  </section>
</template>
