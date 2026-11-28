<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { browserPlatform, type BrowserBookmark, type BrowserHistoryItem } from '@/core/platform/browser'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'
import BookmarkTree from './BookmarkTree.vue'

const props = defineProps<{
  mode: 'bookmarks' | 'history'
  initialQuery?: string
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const platform = browserPlatform()
const query = ref(props.initialQuery ?? '')
const range = ref<1 | 7 | 30 | 0>(7)
const bookmarks = shallowRef<BrowserBookmark[]>([])
const history = shallowRef<BrowserHistoryItem[]>([])
const state = ref<'web' | 'loading' | 'permission' | 'ready' | 'error'>('loading')
let requestId = 0
let disposed = false
let searchTimer: ReturnType<typeof setTimeout> | undefined
let unsubscribe: (() => void) | undefined

const matchingBookmarks = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase()
  if (!needle) return bookmarks.value
  const matches: BrowserBookmark[] = []
  const remaining = [...bookmarks.value].reverse()
  while (remaining.length > 0 && matches.length < 200) {
    const entry = remaining.pop()!
    if (isAllowedLinkUrl(entry.url) &&
      (entry.title.toLocaleLowerCase().includes(needle) || entry.url.toLocaleLowerCase().includes(needle))) {
      matches.push(entry)
    }
    for (const child of [...(entry.children ?? [])].reverse()) remaining.push(child)
  }
  return matches
})

async function refresh(): Promise<void> {
  if (disposed) return
  if (platform.kind === 'web') {
    state.value = 'web'
    return
  }
  const request = ++requestId
  const isCurrent = () => !disposed && request === requestId
  state.value = 'loading'
  try {
    const allowed = await platform.has(props.mode)
    if (!isCurrent()) return
    if (!allowed) {
      bookmarks.value = []
      history.value = []
      state.value = 'permission'
      return
    }
    if (props.mode === 'bookmarks') {
      const roots = await platform.bookmarks()
      if (!isCurrent()) return
      bookmarks.value = roots.flatMap(root => root.title || root.url ? [root] : root.children ?? [])
    } else {
      const startTime = range.value === 0 ? 0 : Date.now() - range.value * 86_400_000
      const items = await platform.history(query.value.trim(), startTime)
      if (!isCurrent()) return
      history.value = items.filter(item => isAllowedLinkUrl(item.url))
    }
    state.value = 'ready'
  } catch {
    if (isCurrent()) state.value = 'error'
  }
}

async function requestAccess(): Promise<void> {
  state.value = 'loading'
  try {
    await platform.request(props.mode)
    await refresh()
  } catch {
    if (!disposed) state.value = 'error'
  }
}

function formatVisit(time?: number): string {
  return typeof time === 'number' && Number.isFinite(time) && Math.abs(time) <= 8.64e15
    ? new Intl.DateTimeFormat(document.documentElement.lang || undefined, { dateStyle: 'short', timeStyle: 'short' }).format(time)
    : ''
}

watch(() => props.initialQuery, value => { query.value = value ?? '' })
watch([query, range], () => {
  if (props.mode !== 'history' || state.value === 'web' || state.value === 'permission') return
  requestId++
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void refresh(), 200)
})

onMounted(() => {
  unsubscribe = platform.onPermissionChange(() => void refresh())
  void refresh()
})

onBeforeUnmount(() => {
  disposed = true
  unsubscribe?.()
  clearTimeout(searchTimer)
})
</script>

<template>
  <div class="h-full min-h-0 overflow-y-auto p-4 text-white" :data-browser-data="mode">
    <p v-if="state === 'web'" role="status" class="text-sm text-white/65">{{ t('desktop.searchExtensionOnly') }}</p>
    <button v-else-if="state === 'permission'" type="button" class="rounded-lg bg-white/15 px-3 py-2 text-sm" @click="requestAccess">
      {{ t(`browserData.${mode}.allow`) }}
    </button>
    <div v-else class="space-y-3">
      <div class="flex flex-wrap gap-2">
        <input v-model="query" type="search" :aria-label="t(`browserData.${mode}.search`)"
          :placeholder="t(`browserData.${mode}.search`)" class="min-w-0 flex-1 rounded-lg border border-white/20 bg-black/25 px-3 py-2 text-sm" />
        <select v-if="mode === 'history'" v-model="range" :aria-label="t('browserData.history.range')" class="rounded-lg bg-[#23252a] px-2 py-1 text-sm">
          <option v-for="days in [1, 7, 30, 0]" :key="days" :value="days">{{ t(`browserData.history.days.${days}`) }}</option>
        </select>
      </div>
      <p v-if="state === 'loading'" role="status" class="text-sm text-white/60">{{ t('common.loading') }}</p>
      <div v-else-if="state === 'error'" role="status" class="space-y-2 text-sm text-white/70">
        <p>{{ t(`browserData.${mode}.error`) }}</p>
        <button type="button" class="underline" @click="refresh">{{ t('common.retry') }}</button>
      </div>
      <BookmarkTree v-else-if="mode === 'bookmarks' && matchingBookmarks.length" :nodes="matchingBookmarks" />
      <ul v-else-if="mode === 'history' && history.length" class="space-y-1">
        <li v-for="item in history" :key="item.id">
          <a :href="item.url" :title="item.url" target="_blank" rel="noopener noreferrer" class="block rounded-lg bg-white/5 px-3 py-2 hover:bg-white/10">
            <span class="block truncate text-[13px] text-white/85">{{ item.title || item.url }}</span>
            <span class="block truncate text-[11px] text-white/50">{{ formatVisit(item.lastVisitTime) }} {{ item.url }}</span>
          </a>
        </li>
      </ul>
      <p v-else role="status" class="text-sm text-white/55">{{ t('browserData.empty') }}</p>
    </div>
  </div>
</template>
