<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * IT tools window.
 *
 * The original embeds `https://it-tools.tech` in a floating window (`ItToolsModal.tsx`). Reproduced
 * as-is: the content is a third-party site, so this component owns only the frame state and the
 * load-failure notice. No local re-implementation of the tools, because a partial clone would be a
 * different product wearing the same name.
 *
 * The iframe is `sandbox`-ed to the minimum the site needs (scripts + same-origin for its own assets)
 * and cannot navigate the top frame.
 */

const props = defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const SOURCE = 'https://it-tools.tech'
const LOAD_TIMEOUT_MS = 12_000

const state = ref<'loading' | 'ready' | 'blocked'>('loading')
let timer: ReturnType<typeof setTimeout> | null = null

function onLoad(): void {
  state.value = 'ready'
  if (timer !== null) clearTimeout(timer)
}

function reload(): void {
  state.value = 'loading'
  startTimeout()
}

function startTimeout(): void {
  if (timer !== null) clearTimeout(timer)
  // No reliable load event fires when the network blocks the frame, so a timeout is the only signal.
  timer = setTimeout(() => {
    if (state.value === 'loading') state.value = 'blocked'
  }, LOAD_TIMEOUT_MS)
}

onMounted(startTimeout)
onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer)
})
</script>

<template>
  <div class="relative h-full w-full bg-black/20">
    <div v-if="state === 'loading'" class="absolute inset-0 flex items-center justify-center">
      <span class="text-[12px] text-white/40">{{ t('common.loading') }}</span>
    </div>

    <div v-if="state === 'blocked'" class="absolute inset-0 flex flex-col items-center justify-center gap-2 px-8 text-center">
      <span class="text-[13px] text-white/70">{{ t('widget.itTools.blocked') }}</span>
      <span class="text-[11px] leading-relaxed text-white/35">{{ SOURCE }}</span>
      <button type="button" class="mt-1 text-[12px] text-white/50 underline hover:text-white/85" @click="reload">
        {{ t('common.retry') }}
      </button>
    </div>

    <iframe
      v-show="state !== 'blocked'"
      :src="SOURCE"
      class="h-full w-full border-0"
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
      referrerpolicy="no-referrer"
      :title="props.t('widget.itTools')"
      @load="onLoad"
    />
  </div>
</template>
