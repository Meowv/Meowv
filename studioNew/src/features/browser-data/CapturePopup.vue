<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { browserPlatform } from '@/core/platform/browser'
import { detectLocale, translate } from '@/features/desktop/i18n/messages'
import { normalizeCapture, storeLinkCapture, takeLinkCapture, type CapturedLink } from './linkCapture'

const platform = browserPlatform()
const language = detectLocale(navigator.language)
document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en'
const t = (key: string) => translate(language, key)

const link = ref<CapturedLink | null>(null)
const state = ref<'loading' | 'ready' | 'unsupported' | 'opening' | 'failed'>('loading')

onMounted(async () => {
  try {
    link.value = normalizeCapture(await platform.activeTab())
    state.value = link.value ? 'ready' : 'unsupported'
  } catch {
    state.value = 'unsupported'
  }
})

async function open(): Promise<void> {
  if (!link.value || state.value === 'opening') return
  state.value = 'opening'
  let id: string | undefined
  try {
    id = storeLinkCapture(localStorage, link.value)
    await platform.openCapture(id)
    window.close()
  } catch {
    if (id) takeLinkCapture(localStorage, id)
    state.value = 'failed'
  }
}
</script>

<template>
  <main class="w-[320px] min-h-[108px] bg-[#191c22] p-4 text-white" data-capture-popup>
    <h1 class="text-sm font-semibold">{{ t('browserData.capture.heading') }}</h1>
    <p v-if="state === 'loading'" role="status" class="mt-2 text-sm text-white/60">{{ t('common.loading') }}</p>
    <p v-else-if="state === 'unsupported'" role="status" class="mt-2 text-sm text-white/60">
      {{ t('browserData.capture.unsupported') }}
    </p>
    <template v-else-if="link">
      <p class="mt-2 truncate text-sm text-white/85">{{ link.title }}</p>
      <p class="mt-0.5 truncate text-xs text-white/55" :title="link.url">{{ link.url }}</p>
      <p v-if="state === 'failed'" role="alert" class="mt-2 text-xs text-red-300">{{ t('browserData.capture.failed') }}</p>
      <button type="button" class="mt-3 w-full rounded-lg bg-white/15 px-3 py-2 text-sm hover:bg-white/20"
        :disabled="state === 'opening'" @click="open"
      >{{ t(state === 'opening' ? 'common.loading' : 'browserData.capture.continue') }}</button>
    </template>
  </main>
</template>
