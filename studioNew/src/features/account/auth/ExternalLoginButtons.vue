<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { studioApi, type LoginProvider } from '@/core/api'
import { beginExternalAuthorization } from './externalAuthorization'

const props = defineProps<{ bind?: boolean; linked?: LoginProvider[]; t: (key: string, params?: Record<string, string | number>) => string }>()
const providers = ref<LoginProvider[]>([])
const busy = ref(false)
const failed = ref(false)
const controller = new AbortController()
const labels: Record<LoginProvider, string> = { github: 'GitHub', google: 'Google', wechat: '微信 / WeChat' }
const available = computed(() => providers.value.filter(provider => Object.hasOwn(labels, provider) && !props.linked?.includes(provider)))

onMounted(async () => {
  try {
    providers.value = await studioApi.auth.externalProviders(controller.signal)
  } catch {
    // Password and already linked methods continue to work if the availability request fails.
  }
})
onBeforeUnmount(() => controller.abort())

async function start(provider: LoginProvider): Promise<void> {
  if (busy.value) return
  busy.value = true
  failed.value = false
  try {
    const result = await studioApi.auth.beginExternal(provider, Boolean(props.bind), controller.signal)
    if (!controller.signal.aborted) beginExternalAuthorization(result, Boolean(props.bind))
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="available.length" class="mt-2 space-y-2 text-[12px]" data-external-login>
    <p>{{ t(bind ? 'auth.external.link' : 'auth.external.title') }}</p>
    <div class="flex flex-wrap gap-2">
      <button v-for="provider in available" :key="provider" type="button" :disabled="busy"
        class="rounded-lg bg-white/10 px-3 py-2 hover:bg-white/15" @click="start(provider)">{{ labels[provider] }}</button>
    </div>
    <p v-if="failed" role="alert" class="text-red-300">{{ t('auth.external.failed') }}</p>
  </section>
</template>
