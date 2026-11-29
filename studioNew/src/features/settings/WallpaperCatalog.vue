<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import catalogUrl from './wallpaper-catalog.json?url&no-inline'
import { builtinWallpaperUrl } from '@/features/desktop/data/defaultLayout'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'

const props = defineProps<{
  language: string
  disabled: boolean
  t: (key: string) => string
}>()
const emit = defineEmits<{ apply: [url: string] }>()
type Entry = { id: string; title: string; titleZh?: string; image: string }
const items = ref<Entry[]>([])
const selected = ref<Entry | null>(null)
const state = ref<'loading' | 'error' | 'ready'>('loading')
let controller: AbortController | undefined

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  const signal = controller.signal
  state.value = 'loading'
  selected.value = null
  try {
    const response = await fetch(catalogUrl, { signal })
    if (!response.ok) throw new Error('Wallpaper catalog unavailable')
    const raw: unknown = await response.json()
    if (!Array.isArray(raw)) throw new Error('Invalid wallpaper catalog')
    const entries: Entry[] = []
    const ids = new Set<string>()
    for (const item of raw) {
      if (!item || typeof item.id !== 'string' || typeof item.title !== 'string' || typeof item.image !== 'string' || ids.has(item.id)) continue
      const image = builtinWallpaperUrl(item.image) ?? (isAllowedLinkUrl(item.image) ? item.image : null)
      if (!image) continue
      ids.add(item.id)
      entries.push({ id: item.id, title: item.title, titleZh: typeof item.titleZh === 'string' ? item.titleZh : undefined, image })
    }
    if (signal.aborted) return
    items.value = entries
    state.value = 'ready'
  } catch {
    if (!signal.aborted) state.value = 'error'
  }
}

function title(entry: Entry): string {
  return props.language === 'zh' ? entry.titleZh || entry.title : entry.title
}

onMounted(() => void load())
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="mt-2 space-y-2" data-wallpaper-catalog>
    <p v-if="state === 'loading'" role="status">{{ t('common.loading') }}</p>
    <div v-else-if="state === 'error'" role="alert">
      <p>{{ t('settings.wallpaper.catalog.error') }}</p>
      <button type="button" class="underline" @click="load">{{ t('common.retry') }}</button>
    </div>
    <p v-else-if="items.length === 0">{{ t('settings.wallpaper.catalog.empty') }}</p>
    <div v-else class="grid grid-cols-2 gap-2">
      <button v-for="item in items" :key="item.id" type="button" :disabled="disabled"
        class="min-w-0 overflow-hidden rounded-lg border border-white/10 text-left" @click="selected = item">
        <img :src="item.image" alt="" loading="lazy" class="h-16 w-full object-cover" />
        <span class="block truncate px-2 py-1">{{ title(item) }}</span>
      </button>
    </div>
    <section v-if="selected" data-wallpaper-catalog-preview class="space-y-2">
      <img :src="selected.image" :alt="title(selected)" class="max-h-44 w-full rounded-lg object-contain" />
      <button type="button" :disabled="disabled" class="rounded-lg bg-white/15 px-3 py-2" @click="emit('apply', selected.image)">
        {{ t('settings.wallpaper.catalog.apply') }}
      </button>
      <button type="button" class="px-3 py-2 underline" @click="selected = null">{{ t('common.cancel') }}</button>
    </section>
  </div>
</template>
