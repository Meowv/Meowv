<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { browserPlatform, type BrowserBookmark, type BrowserHistoryItem } from '@/core/platform/browser'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'
import BookmarkTree from './BookmarkTree.vue'
import BrowserLinkRow from './BrowserLinkRow.vue'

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
const selected = shallowRef<BrowserBookmark | BrowserHistoryItem | null>(null)
const feedback = ref<{ key: string; error: boolean } | null>(null)
const removing = ref(false)
const confirmation = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
let removeButton: HTMLElement | null = null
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
      selected.value = null
      removeButton = null
      feedback.value = null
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

async function copy(url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url)
    feedback.value = { key: 'browserData.action.copied', error: false }
  } catch {
    feedback.value = { key: 'browserData.action.copyFailed', error: true }
  }
}

function confirm(item: BrowserBookmark | BrowserHistoryItem): void {
  if (state.value !== 'ready' || removing.value || !isAllowedLinkUrl(item.url)) return
  removeButton = document.activeElement instanceof HTMLElement ? document.activeElement : null
  selected.value = item
  feedback.value = null
  void nextTick(() => confirmation.value?.focus())
}

function cancelRemoval(): void {
  if (removing.value) return
  selected.value = null
  removeButton?.focus()
  removeButton = null
}

async function remove(): Promise<void> {
  const item = selected.value
  if (!item || !isAllowedLinkUrl(item.url) || removing.value) return
  removing.value = true
  feedback.value = null
  try {
    const allowed = await platform.has(props.mode)
    if (disposed || selected.value !== item) return
    if (!allowed) {
      await refresh()
      return
    }
    if (props.mode === 'bookmarks') await platform.removeBookmark(item.id)
    else await platform.removeHistoryUrl(item.url)
    selected.value = null
    removeButton = null
    feedback.value = { key: 'browserData.action.removed', error: false }
    await refresh()
    if (!disposed && state.value === 'ready') searchInput.value?.focus({ preventScroll: true })
  } catch {
    feedback.value = { key: 'browserData.action.removeFailed', error: true }
  } finally {
    removing.value = false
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
    <button v-else-if="state === 'permission'" type="button" data-browser-allow class="rounded-lg bg-white/15 px-3 py-2 text-sm" @click="requestAccess">
      {{ t(`browserData.${mode}.allow`) }}
    </button>
    <div v-else class="space-y-3">
      <div class="flex flex-wrap gap-2">
        <input ref="searchInput" v-model="query" type="search" :aria-label="t(`browserData.${mode}.search`)"
          :placeholder="t(`browserData.${mode}.search`)" class="min-w-0 flex-1 rounded-lg border border-white/20 bg-black/25 px-3 py-2 text-sm" />
        <select v-if="mode === 'history'" v-model="range" :aria-label="t('browserData.history.range')" class="rounded-lg bg-[#23252a] px-2 py-1 text-sm">
          <option v-for="days in [1, 7, 30, 0]" :key="days" :value="days">{{ t(`browserData.history.days.${days}`) }}</option>
        </select>
      </div>
      <p v-if="feedback" :role="feedback.error ? 'alert' : 'status'" class="text-sm"
        :class="feedback.error ? 'text-red-300' : 'text-white/70'">{{ t(feedback.key) }}</p>
      <section v-if="selected" ref="confirmation" :aria-labelledby="`browser-${mode}-remove-heading`" tabindex="-1"
        class="space-y-2 rounded-lg bg-white/10 p-3 text-sm" data-browser-confirm @keydown.esc.stop.prevent="cancelRemoval">
        <p :id="`browser-${mode}-remove-heading`">{{ t(`browserData.${mode}.confirmRemove`, { title: selected.title || selected.url || '' }) }}</p>
        <div class="flex gap-2">
          <button type="button" class="rounded bg-red-500/20 px-3 py-1" :disabled="removing" @click="remove">{{ t('common.confirm') }}</button>
          <button type="button" class="rounded bg-white/10 px-3 py-1" :disabled="removing" @click="cancelRemoval">{{ t('common.cancel') }}</button>
        </div>
      </section>
      <p v-if="state === 'loading'" role="status" class="text-sm text-white/60">{{ t('common.loading') }}</p>
      <div v-else-if="state === 'error'" role="status" class="space-y-2 text-sm text-white/70">
        <p>{{ t(`browserData.${mode}.error`) }}</p>
        <button type="button" class="underline" @click="refresh">{{ t('common.retry') }}</button>
      </div>
      <BookmarkTree v-else-if="mode === 'bookmarks' && matchingBookmarks.length" :nodes="matchingBookmarks" :t="t"
        @copy="copy" @remove="confirm" />
      <ul v-else-if="mode === 'history' && history.length" class="space-y-1">
        <li v-for="item in history" :key="item.id">
          <BrowserLinkRow v-if="isAllowedLinkUrl(item.url)" :title="item.title || item.url" :url="item.url" :t="t"
            :detail="[formatVisit(item.lastVisitTime), item.url].filter(Boolean).join(' · ')"
            @copy="copy(item.url)" @remove="confirm(item)" />
        </li>
      </ul>
      <p v-else role="status" class="text-sm text-white/55">{{ t('browserData.empty') }}</p>
    </div>
  </div>
</template>
