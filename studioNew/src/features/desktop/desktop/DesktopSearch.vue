<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { browserPlatform } from '@/core/platform/browser'
import { useSettingsStore } from '../stores/settings'
import { SEARCH_MODES, webSearchTarget, type SearchMode } from '../utils/search'

const props = defineProps<{
  items: DesktopItem[]
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'activate', item: DesktopItem): void
  (event: 'open-url', url: string): void
  (event: 'search-browser', mode: 'bookmarks' | 'history', query: string): void
}>()

const settings = useSettingsStore()
const query = ref('')
const mode = computed(() => settings.searchMode)
const modeOpen = ref(false)
const resultsOpen = ref(false)
const activeIndex = ref(0)
const rootRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)

const trimmed = computed(() => query.value.trim())
const extension = browserPlatform().kind === 'extension'

const desktopResults = computed(() => {
  const needle = trimmed.value.toLowerCase()
  if (mode.value !== 'desktop' || needle === '') return []
  return props.items
    .filter((item) => item.type !== 'app')
    .filter((item) => item.title.toLowerCase().includes(needle) || (item.url ?? '').toLowerCase().includes(needle))
    .slice(0, 8)
})

const browserMode = computed(() => mode.value === 'bookmarks' || mode.value === 'history')
const modeBlocked = computed(() => browserMode.value && !extension)

const emptyMessage = computed(() => {
  if (modeBlocked.value) return props.t('desktop.searchExtensionOnly')
  if (trimmed.value === '') return props.t('desktop.searchEmpty')
  if (mode.value === 'desktop' && desktopResults.value.length === 0) return props.t('desktop.searchNoResults')
  return ''
})

function submit(): void {
  const value = trimmed.value
  if (value === '' || modeBlocked.value) return

  if (mode.value === 'bookmarks' || mode.value === 'history') {
    emit('search-browser', mode.value, value)
    closeResults()
    return
  }

  if (mode.value === 'desktop') {
    const chosen = desktopResults.value[activeIndex.value] ?? desktopResults.value[0]
    if (chosen) {
      emit('activate', chosen)
      closeResults()
    }
    return
  }

  if (mode.value === 'web' || mode.value === 'bing') {
    const url = webSearchTarget(value, mode.value)
    if (url) {
      emit('open-url', url)
      query.value = ''
      closeResults()
    }
  }
}

function selectMode(next: SearchMode): void {
  void settings.setSearchMode(next)
  modeOpen.value = false
  onInput()
  void nextTick(() => inputRef.value?.focus())
}

function closeResults(): void {
  resultsOpen.value = false
  activeIndex.value = 0
}

function onInput(): void {
  activeIndex.value = 0
  resultsOpen.value = mode.value === 'desktop' || modeBlocked.value || trimmed.value !== ''
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = Math.min(activeIndex.value + 1, Math.max(0, desktopResults.value.length - 1))
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = Math.max(0, activeIndex.value - 1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    submit()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    modeOpen.value = false
    closeResults()
    inputRef.value?.blur()
  }
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!rootRef.value?.contains(event.target as Node)) {
    modeOpen.value = false
    closeResults()
  }
}

function closeModeMenu(event: KeyboardEvent): void {
  if (event.isComposing || event.defaultPrevented || !modeOpen.value) return
  event.preventDefault()
  modeOpen.value = false
  void nextTick(() => inputRef.value?.focus())
}

onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocumentPointerDown))
</script>

<template>
  <div ref="rootRef" class="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center px-6 pt-16 md:pt-20" @keydown.esc="closeModeMenu">
    <div class="pointer-events-auto w-full max-w-[580px]">
      <div class="relative">
        <!-- Mode switch, occupying the same left gutter as the original's mode glyph. -->
        <button
          type="button"
          class="absolute left-4 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white/80"
          :aria-label="t(`desktop.searchMode.${mode}`)"
          :title="t(`desktop.searchMode.${mode}`)"
          :aria-expanded="modeOpen"
          aria-haspopup="listbox"
          @click.stop="modeOpen = !modeOpen"
        >
          <svg v-if="mode === 'web' || mode === 'bing'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
          </svg>
          <svg v-else-if="mode === 'bookmarks'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
          </svg>
          <svg v-else-if="mode === 'history'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
          </svg>
          <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8" />
          </svg>
        </button>

        <input
          ref="inputRef"
          v-model="query"
          type="text"
          class="w-full rounded-full border border-white/10 bg-black/30 py-3 pl-14 pr-10 text-[14px] font-medium text-white shadow-2xl backdrop-blur-xl transition-colors placeholder:text-white/40 hover:border-white/20 hover:bg-black/40 focus:border-white/30 focus:bg-black/50 focus:outline-none md:py-3.5"
          :placeholder="t('desktop.searchPlaceholder')"
          :aria-label="t('desktop.searchPlaceholder')"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="search"
          @input="onInput"
          @keydown="onKeydown"
          @focus="onInput"
        />

        <!-- Mode dropdown -->
        <div
          v-if="modeOpen"
          class="absolute left-2 top-[calc(100%+8px)] z-40 w-[200px] rounded-2xl border border-white/10 bg-[#1a1c1a]/80 p-2 shadow-2xl backdrop-blur-2xl"
          role="listbox"
        >
          <button
            v-for="entry in SEARCH_MODES"
            :key="entry"
            type="button"
            class="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] transition-colors"
            :class="entry === mode ? 'bg-white/15 text-white shadow-md shadow-black/20' : 'text-white/70 hover:bg-white/[0.08]'"
            role="option"
            :aria-selected="entry === mode"
            @click="selectMode(entry)"
          >
            {{ t(`desktop.searchMode.${entry}`) }}
          </button>
        </div>

        <!-- Results / hints -->
        <div
          v-if="resultsOpen && (emptyMessage || desktopResults.length > 0)"
          class="absolute inset-x-0 top-[calc(100%+8px)] z-30 overflow-hidden rounded-2xl border border-white/10 bg-[#1a1c1a]/85 p-2 shadow-2xl backdrop-blur-2xl"
        >
          <p v-if="emptyMessage" class="px-3 py-2 text-[12px] text-white/45">{{ emptyMessage }}</p>
          <button
            v-for="(item, index) in desktopResults"
            :key="item.id"
            type="button"
            class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors"
            :class="index === activeIndex ? 'bg-white/15' : 'hover:bg-white/[0.08]'"
            @click="emit('activate', item); closeResults()"
          >
            <span class="truncate text-[13px] text-white/90">{{ item.title }}</span>
            <span class="ml-auto shrink-0 truncate text-[11px] text-white/35">{{ item.url || item.widgetType }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
