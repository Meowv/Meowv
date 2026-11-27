<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { studioApi } from '@/core/api'
import { getFaviconBaseUrl, resolveIcon } from '@/features/providers'
import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'
import { useDesktopStore } from '@/features/desktop/stores/desktop'
import { DESKTOP_LIMITS } from '@/types/desktop'
import {
  INITIAL_RENDER_COUNT,
  SEARCH_DEBOUNCE_MS,
  SEARCH_LIMIT,
  categoryLabelKey,
  collectExistingUrls,
  exceedsItemLimit,
  isAbortError,
  makeCategoryFolder,
  makeSiteItem,
  nextVisibleCount,
  normalizeUrlForCompare,
  partitionSites,
  shouldLoadMore,
  sortBySortOrder,
  visibleSlice,
} from './logic'
import type {
  AddNotice,
  ExploreSite,
  ExploreTranslate,
  PresetCategory,
  PresetSite,
  SearchResult,
} from './types'

/**
 * Explore World window *body*. The frame (title bar, drag, resize, close) is owned by WindowHost;
 * this component only renders the two-pane preset browser and writes links to the desktop store.
 *
 * Public catalog reads use the Studio API. Complete category lists are cached locally so a
 * category folder always contains the full list, including rows not yet rendered on screen.
 */

const props = defineProps<{ t: ExploreTranslate }>()
const emit = defineEmits<{ close: [] }>()
const t = props.t

const desktop = useDesktopStore()

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const categories = ref<PresetCategory[]>([])
const loadingCategories = ref(true)
const categoriesError = ref<string | null>(null)
const activeCategoryId = ref('')

/** Per-category cache. Kept outside Vue's reactivity: only `activeSites` drives rendering. */
const siteCache = new Map<string, PresetSite[]>()
let sitesRequestSeq = 0
const categoriesController = new AbortController()
let sitesController: AbortController | null = null
const activeSites = ref<PresetSite[]>([])
const sitesLoading = ref(false)
const sitesError = ref<string | null>(null)

const searchQuery = ref('')
const searchRetryToken = ref(0)
const searchResults = ref<SearchResult[] | null>(null)
const searchLoading = ref(false)
const searchError = ref<string | null>(null)

const visibleCount = ref(INITIAL_RENDER_COUNT)
const contentEl = ref<HTMLElement | null>(null)
const showSidebar = ref(false)

const addedSites = shallowRef<ReadonlyMap<string, string>>(new Map())
const categoryFolders = shallowRef<ReadonlyMap<string, string>>(new Map())
const brokenIcons = shallowRef<ReadonlySet<string>>(new Set())
const notice = ref<AddNotice | null>(null)

/** Shared Studio favicon proxy used by both catalog rows and desktop links. */
const faviconBaseUrl = computed(() => getFaviconBaseUrl())

interface PickerState {
  kind: 'site' | 'folder'
  site?: ExploreSite
  category?: PresetCategory
  x: number
  y: number
}
const picker = ref<PickerState | null>(null)

let searchTimer: ReturnType<typeof setTimeout> | null = null
let searchController: AbortController | null = null
let noticeTimer: ReturnType<typeof setTimeout> | null = null

// ---------------------------------------------------------------------------
// Derived
// ---------------------------------------------------------------------------
const activeCategory = computed<PresetCategory | null>(
  () => categories.value.find((cat) => cat.id === activeCategoryId.value) ?? categories.value[0] ?? null,
)

const searchMode = computed(() => Boolean(searchQuery.value.trim()))
const loading = computed(() => loadingCategories.value || (searchMode.value ? searchLoading.value : sitesLoading.value))
const loadError = computed(() => categoriesError.value || (searchMode.value ? searchError.value : sitesError.value))
const displaySites = computed<ExploreSite[]>(() => searchResults.value ?? activeSites.value)
const visibleSites = computed(() => visibleSlice(displaySites.value, visibleCount.value))
const hasMore = computed(() => visibleCount.value < displaySites.value.length)
const existingUrls = computed(() => collectExistingUrls(desktop.flatItems))
const addedSiteIds = computed(() => new Set([...addedSites.value]
  .filter(([, url]) => existingUrls.value.has(normalizeUrlForCompare(url)))
  .map(([id]) => id)))
const folderAddedIds = computed(() => {
  const itemIds = new Set(desktop.flatItems.map((item) => item.id))
  return new Set([...categoryFolders.value]
    .filter(([, folderId]) => itemIds.has(folderId))
    .map(([categoryId]) => categoryId))
})
const pageCount = computed(() => desktop.visiblePages.length)

const headerTitle = computed(() => {
  if (searchMode.value) return t('explore.searchResults')
  if (activeCategory.value) return getCategoryLabel(activeCategory.value.name)
  return t('explore.title')
})

const noticeClass = computed(() => {
  if (notice.value?.kind === 'success') return 'border-green-400/25 bg-green-400/10 text-green-300'
  if (notice.value?.kind === 'warning') return 'border-amber-400/25 bg-amber-400/10 text-amber-200'
  return 'border-red-400/25 bg-red-400/10 text-red-200'
})

function getCategoryLabel(name: string): string {
  const key = categoryLabelKey(name)
  const translated = t(key)
  return translated === key ? name : translated
}

function categoryOf(site: ExploreSite): { name: string; icon: string } | null {
  if (!('category_name' in site)) return null
  return { name: site.category_name, icon: site.category_icon }
}

function iconState(site: ExploreSite) {
  const resolved = resolveIcon({ type: 'link', title: site.title, icon: site.icon, url: site.url }, faviconBaseUrl.value)
  if (brokenIcons.value.has(site.id) && resolved.kind === 'image') {
    return { ...resolved, kind: 'letter' as const, src: undefined }
  }
  return resolved
}

function onIconError(id: string): void {
  brokenIcons.value = new Set(brokenIcons.value).add(id)
}

function showNotice(kind: AddNotice['kind'], message: string): void {
  notice.value = { kind, message }
  if (noticeTimer !== null) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.value = null }, 4000)
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
async function loadCategories(): Promise<void> {
  loadingCategories.value = true
  categoriesError.value = null
  try {
    const data = await studioApi.catalog.categories(categoriesController.signal)
    if (categoriesController.signal.aborted) return
    const list = sortBySortOrder(data?.categories ?? [])
    categories.value = list
    activeCategoryId.value = list[0]?.id ?? ''
    if (list.length > 0) {
      await loadSitesForCategory(list[0]!.id)
    } else {
      activeSites.value = []
    }
  } catch (error) {
    if (!categoriesController.signal.aborted && !isAbortError(error)) {
      categories.value = []
      activeSites.value = []
      categoriesError.value = t('explore.categoriesError')
    }
  } finally {
    loadingCategories.value = false
  }
}

async function loadSitesForCategory(categoryId: string): Promise<void> {
  const requestSeq = ++sitesRequestSeq
  sitesController?.abort()
  sitesController = null
  const cached = siteCache.get(categoryId)
  if (cached) {
    activeSites.value = cached
    sitesLoading.value = false
    sitesError.value = null
    return
  }

  const controller = new AbortController()
  sitesController = controller
  activeSites.value = []
  sitesLoading.value = true
  sitesError.value = null
  try {
    const data = await studioApi.catalog.sites(categoryId, controller.signal)
    if (controller.signal.aborted) return
    const sites = sortBySortOrder(data?.sites ?? [])
    siteCache.set(categoryId, sites)
    if (requestSeq === sitesRequestSeq && activeCategoryId.value === categoryId) {
      activeSites.value = sites
    }
  } catch (error) {
    if (!controller.signal.aborted && !isAbortError(error)) {
      siteCache.delete(categoryId)
      if (requestSeq === sitesRequestSeq && activeCategoryId.value === categoryId) {
        activeSites.value = []
        sitesError.value = t('explore.sitesError')
      }
    }
  } finally {
    if (requestSeq === sitesRequestSeq) sitesLoading.value = false
  }
}

function selectCategory(category: PresetCategory): void {
  if (activeCategoryId.value === category.id && searchResults.value === null && !searchQuery.value.trim()) return
  activeCategoryId.value = category.id
  searchQuery.value = ''
  searchResults.value = null
  searchError.value = null
  visibleCount.value = INITIAL_RENDER_COUNT
  showSidebar.value = false
  picker.value = null
  if (contentEl.value) contentEl.value.scrollTop = 0
  void loadSitesForCategory(category.id)
}

watch([searchQuery, searchRetryToken], ([query]) => {
  if (searchTimer !== null) clearTimeout(searchTimer)
  if (searchController !== null) {
    searchController.abort()
    searchController = null
  }

  const q = query.trim()
  if (!q) {
    searchResults.value = null
    searchError.value = null
    searchLoading.value = false
    visibleCount.value = INITIAL_RENDER_COUNT
    return
  }

  searchLoading.value = true
  searchError.value = null
  searchTimer = setTimeout(() => {
    const controller = new AbortController()
    searchController = controller
    studioApi.catalog
      .search(q, SEARCH_LIMIT, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        searchResults.value = data.results
        visibleCount.value = INITIAL_RENDER_COUNT
        if (contentEl.value) contentEl.value.scrollTop = 0
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        searchResults.value = []
        searchError.value = t('explore.searchError')
      })
      .finally(() => {
        if (!controller.signal.aborted) searchLoading.value = false
      })
  }, SEARCH_DEBOUNCE_MS)
})

function onScroll(): void {
  const el = contentEl.value
  if (!el || !hasMore.value) return
  if (shouldLoadMore(el.scrollHeight, el.scrollTop, el.clientHeight)) {
    visibleCount.value = nextVisibleCount(visibleCount.value, displaySites.value.length)
  }
}

function loadMore(): void {
  visibleCount.value = nextVisibleCount(visibleCount.value, displaySites.value.length)
}

// ---------------------------------------------------------------------------
// Writes — every mutation is preceded by a snapshot so the action can be undone
// ---------------------------------------------------------------------------
function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function canAddToPage(pageIndex: number, incoming: number): boolean {
  if (exceedsItemLimit(desktop.flatItems.length, incoming, DESKTOP_LIMITS.maxItems)) {
    showNotice('error', t('explore.desktopFull'))
    return false
  }
  // `visiblePages` carries a virtual trailing page; it can be persisted only while under maxPages.
  if (pageIndex >= desktop.layout.pages.length && desktop.layout.pages.length >= DESKTOP_LIMITS.maxPages) {
    showNotice('error', t('explore.pageFull'))
    return false
  }
  return true
}

function addOneSite(site: ExploreSite, pageIndex: number): void {
  if (!isAllowedLinkUrl(site.url)) {
    showNotice('warning', t('explore.unsafeUrl'))
    return
  }
  if (existingUrls.value.has(normalizeUrlForCompare(site.url))) {
    showNotice('warning', t('explore.alreadyOnDesktop'))
    return
  }
  if (!canAddToPage(pageIndex, 1)) return

  desktop.saveSnapshot()
  const duplicate = desktop.addItem(makeSiteItem(site, uniqueId('preset')), pageIndex)
  if (duplicate) {
    showNotice('warning', t('explore.alreadyOnDesktop'))
    return
  }
  addedSites.value = new Map(addedSites.value).set(site.id, site.url)
  showNotice('success', t('explore.added'))
}

function addCategoryAsFolder(category: PresetCategory, pageIndex: number): void {
  const sites = siteCache.get(category.id)
  if (!sites || sitesLoading.value || sitesError.value) return
  const { fresh, duplicates } = partitionSites(sites, existingUrls.value)
  const safe = fresh.filter((site) => isAllowedLinkUrl(site.url))
  const unsafeCount = fresh.length - safe.length

  if (safe.length === 0) {
    showNotice('warning', unsafeCount > 0 ? t('explore.unsafeUrl') : t('explore.alreadyOnDesktop'))
    return
  }
  if (!canAddToPage(pageIndex, 1 + safe.length)) return

  desktop.saveSnapshot()
  const { folder } = makeCategoryFolder({
    category,
    sites: safe,
    existingUrls: existingUrls.value,
    displayName: getCategoryLabel(category.name),
    folderId: uniqueId('folder-explore'),
    childId: () => uniqueId('preset'),
  })
  desktop.addItem(folder, pageIndex)
  categoryFolders.value = new Map(categoryFolders.value).set(category.id, folder.id)

  const skipped = duplicates.length + unsafeCount
  const addedText = t('explore.addedCount', { count: safe.length })
  showNotice(
    'success',
    skipped > 0 ? `${addedText} · ${t('explore.skippedDuplicates', { count: skipped })}` : addedText,
  )
}

function openPicker(event: MouseEvent, state: Pick<PickerState, 'kind' | 'site' | 'category'>): void {
  if (pageCount.value <= 1) {
    applyAdd(state, 0)
    return
  }
  const menuHeight = pageCount.value * 36 + 52
  picker.value = {
    ...state,
    x: Math.max(8, Math.min(event.clientX, window.innerWidth - 190)),
    y: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight)),
  }
}

function applyAdd(state: Pick<PickerState, 'kind' | 'site' | 'category'>, pageIndex: number): void {
  if (state.kind === 'site' && state.site) addOneSite(state.site, pageIndex)
  if (state.kind === 'folder' && state.category) addCategoryAsFolder(state.category, pageIndex)
}

function choosePage(pageIndex: number): void {
  const state = picker.value
  picker.value = null
  if (!state) return
  applyAdd(state, pageIndex)
}

function openSite(site: ExploreSite): void {
  if (!isAllowedLinkUrl(site.url)) {
    showNotice('warning', t('explore.unsafeUrl'))
    return
  }
  window.open(site.url, '_blank', 'noopener,noreferrer')
}

async function copyUrl(site: ExploreSite): Promise<void> {
  try {
    await navigator.clipboard.writeText(site.url)
    showNotice('success', t('explore.copyUrl'))
  } catch {
    showNotice('error', t('explore.copyUrl'))
  }
}

onMounted(() => { void loadCategories() })
onBeforeUnmount(() => {
  categoriesController.abort()
  sitesController?.abort()
  if (searchTimer !== null) clearTimeout(searchTimer)
  if (searchController !== null) searchController.abort()
  if (noticeTimer !== null) clearTimeout(noticeTimer)
})
</script>

<template>
  <div class="relative flex h-full w-full min-h-0 overflow-hidden bg-[#161819] text-white">
    <!-- Mobile category drawer -->
    <div v-if="showSidebar" class="absolute inset-0 z-30 md:hidden" @click="showSidebar = false">
      <div class="absolute inset-0 bg-black/50" />
      <aside
        class="absolute inset-y-0 left-0 flex w-[280px] flex-col border-r border-white/10 bg-[#1c1c1e]/95 backdrop-blur-xl"
        @click.stop
      >
        <div class="flex items-center justify-between px-4 pb-1 pt-4">
          <span class="text-[12px] font-bold uppercase tracking-widest text-white/30">{{ t('explore.title') }}</span>
          <button
            type="button"
            class="rounded-lg bg-white/10 px-2 py-1 text-[11px] text-white/60 hover:text-white"
            @click="showSidebar = false"
          >
            {{ t('explore.closeSidebar') }}
          </button>
        </div>
        <div class="px-4 pb-2 pt-2">
          <div class="relative">
            <svg class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/40" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input
              v-model="searchQuery"
              type="search"
              :placeholder="t('explore.searchPlaceholder')"
              class="w-full rounded-xl border border-white/10 bg-[#202324] py-2.5 pl-10 pr-3 text-[13px] text-white/90 outline-none placeholder:text-white/30 focus:border-[#72d565]/50"
            />
          </div>
        </div>
        <nav class="desktop-scrollbar flex-1 space-y-1 overflow-y-auto px-3 pb-8 pt-2">
          <button
            v-for="category in categories"
            :key="category.id"
            :data-explore-category="category.id"
            type="button"
            class="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors"
            :class="category.id === activeCategoryId && !searchResults ? 'bg-[#72d565] text-black shadow-lg shadow-[#72d565]/20' : 'text-white/70 hover:bg-white/10 hover:text-white'"
            @click="selectCategory(category)"
          >
            <span class="flex min-w-0 items-center gap-3">
              <span class="shrink-0 text-[18px]">{{ category.icon }}</span>
              <span class="truncate text-[14px] font-medium">{{ getCategoryLabel(category.name) }}</span>
            </span>
            <span class="text-[12px] font-semibold opacity-50">{{ category.site_count }}</span>
          </button>
        </nav>
      </aside>
    </div>

    <!-- Desktop sidebar -->
    <aside class="hidden w-[260px] shrink-0 flex-col border-r border-white/10 md:flex">
      <div class="p-5 pb-2">
        <div class="relative">
          <svg class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input
            v-model="searchQuery"
            type="search"
            :placeholder="t('explore.searchPlaceholder')"
            class="w-full rounded-xl border border-white/10 bg-[#202324] py-2.5 pl-10 pr-4 text-[13px] text-white/90 shadow-inner outline-none transition-colors placeholder:text-white/30 hover:bg-[#2a2e30] focus:border-[#72d565]/50"
          />
        </div>
      </div>
      <nav class="desktop-scrollbar flex-1 space-y-1 overflow-y-auto pb-8 pl-5 pr-3 pt-3">
        <div class="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-widest text-white/30">{{ t('explore.title') }}</div>
        <button
          v-for="category in categories"
          :key="category.id"
          :data-explore-category="category.id"
          type="button"
          class="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition-all"
          :class="category.id === activeCategoryId && !searchResults ? 'bg-[#72d565] text-black shadow-lg shadow-[#72d565]/20' : 'text-white/70 hover:bg-white/10 hover:text-white'"
          @click="selectCategory(category)"
        >
          <span class="flex min-w-0 items-center gap-3">
            <span class="shrink-0 text-[18px]" :class="category.id === activeCategoryId && !searchResults ? 'opacity-100' : 'opacity-80'">{{ category.icon }}</span>
            <span class="truncate text-[14px] font-medium">{{ getCategoryLabel(category.name) }}</span>
          </span>
          <span class="text-[12px] font-semibold" :class="category.id === activeCategoryId && !searchResults ? 'text-black/60' : 'text-white/30'">{{ category.site_count }}</span>
        </button>
      </nav>
    </aside>

    <!-- Main pane -->
    <section class="flex min-w-0 flex-1 flex-col">
      <!-- Mobile toolbar: drawer trigger + inline search -->
      <div class="flex items-center gap-2 border-b border-white/10 px-3 py-2 md:hidden">
        <button
          type="button"
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white/70 hover:bg-white/20"
          :aria-label="t('explore.title')"
          @click="showSidebar = true"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12h18"/><path d="M3 6h18"/><path d="M3 18h18"/></svg>
        </button>
        <div class="relative min-w-0 flex-1">
          <svg class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/40" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input
            v-model="searchQuery"
            type="search"
            :placeholder="t('explore.searchPlaceholder')"
            class="w-full rounded-xl border border-white/10 bg-[#202324] py-2 pl-9 pr-3 text-[13px] text-white/90 outline-none placeholder:text-white/30 focus:border-[#72d565]/50"
          />
        </div>
        <button type="button" class="shrink-0 text-white/40 hover:text-white" :aria-label="t('common.close')" @click="emit('close')">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </div>

      <!-- Mobile horizontal category tabs -->
      <div class="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2 md:hidden">
        <button
          v-for="category in categories"
          :key="category.id"
          :data-explore-category="category.id"
          type="button"
          class="shrink-0 rounded-full px-3 py-1.5 text-[12px] transition-colors"
          :class="category.id === activeCategoryId && !searchResults ? 'bg-[#72d565] font-semibold text-black' : 'bg-white/5 text-white/60'"
          @click="selectCategory(category)"
        >
          {{ category.icon }} {{ getCategoryLabel(category.name) }}
        </button>
      </div>

      <header class="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 md:px-6">
        <h1 class="min-w-0 truncate text-base font-bold tracking-tight text-white md:text-xl">
          {{ searchMode ? headerTitle : activeCategory ? `${activeCategory.icon} ${headerTitle}` : headerTitle }}
        </h1>
        <div class="flex shrink-0 items-center gap-2">
          <button
            v-if="activeCategory && !searchMode"
            type="button"
            :disabled="folderAddedIds.has(activeCategory.id) || loadingCategories || sitesLoading || !!sitesError"
            class="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors md:px-3"
            :class="folderAddedIds.has(activeCategory.id) ? 'cursor-default border-green-500/25 bg-green-500/15 text-green-400' : 'cursor-pointer border-blue-500/20 bg-blue-500/10 text-blue-400 hover:border-blue-500/40 hover:bg-blue-500/25'"
            @click="openPicker($event, { kind: 'folder', category: activeCategory })"
          >
            <svg v-if="folderAddedIds.has(activeCategory.id)" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>
            {{ folderAddedIds.has(activeCategory.id) ? t('explore.folderAdded') : t('explore.addCategoryAsFolder') }}
          </button>
          <span class="rounded-full bg-white/5 px-2.5 py-1 text-[12px] font-medium text-white/40">{{ displaySites.length }} {{ t('explore.sites') }}</span>
        </div>
      </header>

      <div ref="contentEl" class="window-content min-h-0 flex-1 overflow-y-auto" @scroll.passive="onScroll">
        <div class="p-4 md:p-6">
          <div v-if="notice" class="mb-3 rounded-xl border px-3 py-2 text-[12px]" :class="noticeClass">{{ notice.message }}</div>

          <!-- Loading -->
          <div v-if="loading" class="flex h-64 items-center justify-center">
            <div class="h-8 w-8 animate-spin rounded-full border-[3px] border-white/20 border-t-white" />
          </div>

          <!-- Explicit failure states: never show fake data -->
          <div v-else-if="loadError" class="flex h-64 flex-col items-center justify-center gap-3 text-center">
            <span class="text-4xl">⚠️</span>
            <p class="text-[14px] font-medium text-white/70">
              {{ loadError }}
            </p>
            <button
              type="button"
              class="rounded-full border border-white/15 bg-white/10 px-4 py-1.5 text-[12px] text-white/70 hover:bg-white/20 hover:text-white"
              @click="categoriesError ? loadCategories() : searchMode ? (searchRetryToken += 1) : activeCategory && loadSitesForCategory(activeCategory.id)"
            >
              {{ t('common.retry') }}
            </button>
          </div>

          <!-- Empty -->
          <div v-else-if="categories.length === 0 || displaySites.length === 0" class="flex h-64 flex-col items-center justify-center text-center text-white/30">
            <span class="mb-3 text-5xl">{{ searchQuery ? '🔍' : '🔌' }}</span>
            <p class="text-[15px] font-medium text-white/40">{{ searchQuery ? t('explore.noResults') : t('explore.noData') }}</p>
            <p class="mt-2 text-[13px]">{{ searchQuery ? t('explore.searchPlaceholder') : t('explore.connectServer') }}</p>
          </div>

          <!-- Site rows -->
          <div v-else class="flex w-full flex-col gap-1">
            <div
              v-for="site in visibleSites"
              :key="site.id"
              :data-explore-site="site.id"
              class="group flex cursor-pointer items-center rounded-xl border border-transparent px-3 py-2 transition-all hover:border-white/5 hover:bg-white/[0.08] active:scale-[0.99] md:px-4 md:py-2.5"
              @click="openSite(site)"
            >
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <span class="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10 text-[13px] shadow-sm">
                  <template v-if="iconState(site).kind === 'glyph'">{{ iconState(site).text }}</template>
                  <img
                    v-else-if="iconState(site).kind === 'image' && iconState(site).src"
                    :src="iconState(site).src"
                    :alt="site.title"
                    class="h-[18px] w-[18px] object-contain"
                    loading="lazy"
                    @error="onIconError(site.id)"
                  />
                  <template v-else>
                    <span class="flex h-8 w-8 items-center justify-center text-[13px] font-semibold text-white" :style="{ backgroundColor: iconState(site).color }">{{ iconState(site).text }}</span>
                  </template>
                </span>
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-[13px] font-semibold text-white/90">{{ site.title }}</span>
                  <span v-if="site.description" class="mt-0.5 truncate text-[11px] text-white/45">{{ site.description }}</span>
                  <span class="mt-0.5 truncate text-[11px] text-white/30">{{ site.url }}</span>
                  <span v-if="categoryOf(site)" class="mt-0.5 truncate text-[11px] text-white/35">
                    {{ categoryOf(site)?.icon }} {{ getCategoryLabel(categoryOf(site)!.name) }}
                  </span>
                </span>
              </div>

              <div class="ml-2 flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  class="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 text-white/50 hover:bg-white/20 hover:text-white"
                  :title="t('explore.copyUrl')"
                  @click.stop="copyUrl(site)"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
                <button
                  type="button"
                  class="flex h-7 w-7 items-center justify-center rounded-full bg-white/5 text-white/50 hover:bg-white/20 hover:text-white"
                  :title="t('explore.open')"
                  @click.stop="openSite(site)"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                </button>
                <button
                  type="button"
                  :disabled="addedSiteIds.has(site.id) || existingUrls.has(normalizeUrlForCompare(site.url))"
                  class="flex h-7 w-7 items-center justify-center rounded-full border transition-all"
                  :class="addedSiteIds.has(site.id) || existingUrls.has(normalizeUrlForCompare(site.url)) ? 'cursor-default border-green-500/30 bg-green-500/20 text-green-400' : 'border-blue-500/25 bg-blue-500/15 text-blue-400 hover:border-blue-500 hover:bg-blue-500/90 hover:text-white'"
                  :title="addedSiteIds.has(site.id) ? t('explore.added') : existingUrls.has(normalizeUrlForCompare(site.url)) ? t('explore.alreadyOnDesktop') : t('explore.addToDesktop')"
                  @click.stop="openPicker($event, { kind: 'site', site })"
                >
                  <svg v-if="addedSiteIds.has(site.id) || existingUrls.has(normalizeUrlForCompare(site.url))" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                  <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
                </button>
              </div>
            </div>

            <div v-if="hasMore" class="flex justify-center py-4">
              <button
                type="button"
                class="rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-[12px] text-white/50 hover:bg-white/10 hover:text-white"
                @click="loadMore"
              >
                {{ t('explore.loadMore') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Page picker -->
    <div v-if="picker" class="fixed inset-0 z-[400]" @click="picker = null">
      <div
        class="absolute w-[180px] rounded-xl border border-white/15 bg-[#1c1c1e]/95 p-1.5 shadow-2xl backdrop-blur-xl"
        :style="{ left: `${picker.x}px`, top: `${picker.y}px` }"
        @click.stop
      >
        <div class="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/35">{{ t('explore.choosePage') }}</div>
        <button
          v-for="index in pageCount"
          :key="index"
          type="button"
          class="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] text-white/80 hover:bg-white/10 hover:text-white"
          @click="choosePage(index - 1)"
        >
          <span class="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-white/10 text-[10px] font-bold text-white/50">{{ index }}</span>
          {{ t('explore.addToPage', { page: index }) }}
        </button>
      </div>
    </div>
  </div>
</template>
