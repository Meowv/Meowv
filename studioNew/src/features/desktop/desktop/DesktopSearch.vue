<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { useSettingsStore } from '../stores/settings'
import { SEARCH_MODES, webSearchTarget, type SearchMode } from '../utils/search'

const props = defineProps<{
  items: DesktopItem[]
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'activate', item: DesktopItem): void
  (event: 'open-url', url: string): void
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

const desktopResults = computed(() => {
  const needle = trimmed.value.toLowerCase()
  if (mode.value !== 'desktop' || needle === '') return []
  return props.items
    .filter((item) => item.type !== 'app')
    .filter((item) => item.title.toLowerCase().includes(needle) || (item.url ?? '').toLowerCase().includes(needle))
    .slice(0, 8)
})


const emptyMessage = computed(() => {
  if (trimmed.value === '') return props.t('desktop.searchEmpty')
  if (mode.value === 'desktop' && desktopResults.value.length === 0) return props.t('desktop.searchNoResults')
  return ''
})

function submit(): void {
  const value = trimmed.value
  if (value === '') return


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
  resultsOpen.value = mode.value === 'desktop' || trimmed.value !== ''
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
        <div class="absolute inset-y-0 left-2 z-50 flex items-center">
          <button
            type="button"
            class="ml-0.5 flex items-center justify-center rounded-full p-2 opacity-80 transition-colors hover:bg-white/10 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            :aria-label="t(`desktop.searchMode.${mode}`)"
            :title="t(`desktop.searchMode.${mode}`)"
            :aria-expanded="modeOpen"
            aria-haspopup="listbox"
            @click.stop="modeOpen = !modeOpen"
          >
            <svg v-if="mode === 'web'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
            </svg>
            <span v-else-if="mode === 'bing'" class="text-[17px] font-bold leading-none text-[#00a4ef]">b</span>
            <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8" />
            </svg>
          </button>
        </div>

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
          class="absolute left-2 top-12 z-50 flex w-[200px] flex-col gap-1 rounded-2xl border border-white/10 bg-[#1a1c1a]/80 p-2 shadow-2xl backdrop-blur-2xl"
          role="listbox"
        >
          <button
            v-for="entry in SEARCH_MODES"
            :key="entry"
            type="button"
            class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors"
            :class="entry === mode ? 'bg-white/15 text-white shadow-md shadow-black/20' : 'text-white/80 hover:bg-white/5'"
            role="option"
            :aria-selected="entry === mode"
            @click="selectMode(entry)"
          >
            <span class="shrink-0">
              <svg v-if="entry === 'web'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
              </svg>
              <span v-else-if="entry === 'bing'" class="block text-[15px] font-bold leading-none text-[#00a4ef]">b</span>
              <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8" />
              </svg>
            </span>
            <span class="text-[13px] font-medium tracking-wide">{{ t(`desktop.searchMode.${entry}`) }}</span>
          </button>
        </div>

        <!-- Results / hints -->
        <div
          v-if="resultsOpen && (emptyMessage || desktopResults.length > 0)"
          class="absolute inset-x-0 top-[calc(100%+8px)] z-30 flex flex-col gap-1 overflow-hidden rounded-2xl border border-white/10 bg-[#1a1c1a]/85 p-2 shadow-2xl backdrop-blur-2xl"
        >
          <p v-if="emptyMessage" class="px-3 py-2 text-[12px] text-white/45">{{ emptyMessage }}</p>
          <button
            v-for="(item, index) in desktopResults"
            :key="item.id"
            type="button"
            class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors"
            :class="index === activeIndex ? 'bg-white/15' : 'hover:bg-white/5'"
            @click="emit('activate', item); closeResults()"
          >
            <span class="truncate text-[13px] font-medium text-white/90">{{ item.title }}</span>
            <span class="ml-auto shrink-0 truncate text-[11px] text-white/35">{{ item.url || item.widgetType }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
