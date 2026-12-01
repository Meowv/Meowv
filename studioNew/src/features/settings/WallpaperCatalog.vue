<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import catalogUrl from './wallpaper-catalog.json?url&no-inline'
import { builtinWallpaperUrl } from '@/features/desktop/data/defaultLayout'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'

const props = defineProps<{
  language: string
  disabled: boolean
  t: (key: string) => string
}>()
const emit = defineEmits<{ apply: [url: string] }>()
type Entry = { id: string; title: string; titleZh?: string; image: string }
const items = ref<Entry[]>([])
const selected = ref<Entry | null>(null)
const state = ref<'loading' | 'ready'>('loading')
let controller: AbortController | undefined

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  const signal = controller.signal
  state.value = 'loading'
  selected.value = null
  dismissToastKey('catalog')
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
    if (!signal.aborted) {
      // 错误文案交给 Toast；这里回到就绪态，避免界面永远停在加载中。
      state.value = 'ready'
      showToast(props.t('settings.wallpaper.catalog.error'), {
        kind: 'error',
        key: 'catalog',
        action: { label: props.t('common.retry'), run: () => void load() },
      })
    }
  }
}

function title(entry: Entry): string {
  return props.language === 'zh' ? entry.titleZh || entry.title : entry.title
}

onMounted(() => void load())
onBeforeUnmount(() => {
  controller?.abort()
  dismissToastKey('catalog')
})
</script>

<template>
  <div class="mt-2 space-y-2" data-wallpaper-catalog>
    <div v-if="state === 'loading'" class="flex h-28 items-center justify-center gap-2 text-[12px] text-white/45" role="status">
      <span class="h-5 w-5 animate-spin rounded-full border-2 border-white/15 border-t-white/70" />
      <span>{{ t('common.loading') }}</span>
    </div>
    <div v-else-if="items.length === 0" class="flex h-28 flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-black/20 text-center">
      <span class="mb-2 text-2xl opacity-30">🖼️</span>
      <p class="text-[12px] text-white/40">{{ t('settings.wallpaper.catalog.empty') }}</p>
    </div>
    <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <button v-for="item in items" :key="item.id" type="button" :disabled="disabled"
        class="group min-w-0 overflow-hidden rounded-xl border bg-black/25 text-left shadow-md transition-all hover:-translate-y-0.5 hover:border-white/30 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
        :class="selected?.id === item.id ? 'border-[#72d565] ring-1 ring-[#72d565]/25' : 'border-white/10'"
        @click="selected = item">
        <img :src="item.image" alt="" loading="lazy" class="h-20 w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        <span class="block truncate px-2.5 py-2 text-[11px] text-white/65 group-hover:text-white">{{ title(item) }}</span>
      </button>
    </div>
    <section v-if="selected" data-wallpaper-catalog-preview class="animate-fadeIn space-y-3 rounded-xl border border-white/10 bg-black/30 p-3">
      <img :src="selected.image" :alt="title(selected)" class="max-h-52 w-full rounded-lg object-contain shadow-lg" />
      <div class="flex gap-2">
        <button type="button" :disabled="disabled" class="studio-primary-button flex-1" @click="emit('apply', selected.image)">
          {{ t('settings.wallpaper.catalog.apply') }}
        </button>
        <button type="button" class="studio-secondary-button" @click="selected = null">{{ t('common.cancel') }}</button>
      </div>
    </section>
  </div>
</template>
