<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { studioApi } from '@/core/api'
import { getFaviconBaseUrl } from '@/shared/site-icons/icons'
import { StudioIcon, categoryIcon } from '@/shared/icons'
import ExploreSiteIcon from './ExploreSiteIcon.vue'
import { isAllowedLinkUrl } from '@/shared/urlPolicy'
import { usePreferencesStore } from '@/features/preferences'
import { useDesktopStore } from '@/features/desktop'
import { DESKTOP_LIMITS } from '@/domain/desktop'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'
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
  ExploreSite,
  ExploreTranslate,
  PresetCategory,
  PresetSite,
  SearchResult,
} from './types'

/**
 * 探索世界窗口**主体**。外框（标题栏、拖动、缩放、关闭）由 WindowHost 负责；
 * 本组件只渲染双栏预设站点浏览器，并把链接写入桌面 store。
 *
 * 公开目录读取走 Studio API。完整分类列表在本地缓存，
 * 因此分类文件夹始终包含全部条目，包括尚未渲染到屏幕上的行。
 */

const props = defineProps<{ t: ExploreTranslate }>()
const t = props.t

const desktop = useDesktopStore()
const settings = usePreferencesStore()

// ---------------------------------------------------------------------------
// 状态
// ---------------------------------------------------------------------------
const categories = ref<PresetCategory[]>([])
const loadingCategories = ref(true)
const categoriesError = ref<string | null>(null)
const activeCategoryId = ref('')

/** 按分类缓存。刻意放在 Vue 响应式之外：只有 `activeSites` 驱动渲染。 */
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

/** 目录行与桌面链接共用的 Studio favicon 代理。 */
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

// ---------------------------------------------------------------------------
// 派生状态
// ---------------------------------------------------------------------------
const activeCategory = computed<PresetCategory | null>(
  () => categories.value.find((cat) => cat.id === activeCategoryId.value) ?? categories.value[0] ?? null,
)

const searchMode = computed(() => Boolean(searchQuery.value.trim()))
const loading = computed(() => loadingCategories.value || (searchMode.value ? searchLoading.value : sitesLoading.value))
const loadError = computed(() => categoriesError.value || (searchMode.value ? searchError.value : sitesError.value))
const loadToastKey = 'explore-load-error'

function retryLoad(): void {
  if (categoriesError.value) void loadCategories()
  else if (searchMode.value) searchRetryToken.value++
  else if (activeCategory.value) void loadSitesForCategory(activeCategory.value.id)
}

watch(loadError, (message) => {
  if (message) {
    showToast(message, {
      kind: 'error', key: loadToastKey,
      action: { label: t('common.retry'), run: retryLoad },
    })
  } else {
    dismissToastKey(loadToastKey)
  }
})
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

function getCategoryLabel(name: string): string {
  const key = categoryLabelKey(name)
  const translated = t(key)
  return translated === key ? name : translated
}

function categoryOf(site: ExploreSite): { name: string; icon: string } | null {
  if (!('category_name' in site)) return null
  return { name: site.category_name, icon: site.category_icon }
}

// ---------------------------------------------------------------------------
// 读取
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
// 写入 —— 每次变更先快照，以便撤销
// ---------------------------------------------------------------------------
function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function canAddToPage(pageIndex: number, incoming: number): boolean {
  if (exceedsItemLimit(desktop.itemCount, incoming, DESKTOP_LIMITS.maxItems)) {
    showToast(t('explore.desktopFull'), { kind: 'error' })
    return false
  }
  // `visiblePages` 含虚拟尾页；只有在不超过 maxPages 时才能持久化。
  if (pageIndex >= desktop.layout.pages.length && desktop.layout.pages.length >= DESKTOP_LIMITS.maxPages) {
    showToast(t('explore.pageFull'), { kind: 'error' })
    return false
  }
  return true
}

function addOneSite(site: ExploreSite, pageIndex: number): void {
  if (!isAllowedLinkUrl(site.url)) {
    showToast(t('explore.unsafeUrl'), { kind: 'warning' })
    return
  }
  if (existingUrls.value.has(normalizeUrlForCompare(site.url))) {
    showToast(t('explore.alreadyOnDesktop'), { kind: 'warning' })
    return
  }
  if (!canAddToPage(pageIndex, 1)) return

  desktop.saveSnapshot()
  const duplicate = desktop.addItem(makeSiteItem(site, uniqueId('preset')), pageIndex)
  if (duplicate) {
    showToast(t('explore.alreadyOnDesktop'), { kind: 'warning' })
    return
  }
  addedSites.value = new Map(addedSites.value).set(site.id, site.url)
  showToast(t('explore.added'), { kind: 'success' })
}

function addCategoryAsFolder(category: PresetCategory, pageIndex: number): void {
  const sites = siteCache.get(category.id)
  if (!sites || sitesLoading.value || sitesError.value) return
  const { fresh, duplicates } = partitionSites(sites, existingUrls.value)
  const safe = fresh.filter((site) => isAllowedLinkUrl(site.url))
  const unsafeCount = fresh.length - safe.length

  if (safe.length === 0) {
    showToast(unsafeCount > 0 ? t('explore.unsafeUrl') : t('explore.alreadyOnDesktop'), { kind: 'warning' })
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
  showToast(
    skipped > 0 ? `${addedText} · ${t('explore.skippedDuplicates', { count: skipped })}` : addedText,
    { kind: 'success' },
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
    showToast(t('explore.unsafeUrl'), { kind: 'warning' })
    return
  }
  if (settings.linkOpenMode === 'same-tab') window.location.assign(site.url)
  else window.open(site.url, '_blank', 'noopener,noreferrer')
}

async function copyUrl(site: ExploreSite): Promise<void> {
  try {
    await navigator.clipboard.writeText(site.url)
    showToast(t('explore.copyUrl'), { kind: 'success' })
  } catch {
    showToast(t('explore.copyUrl'), { kind: 'error' })
  }
}

onMounted(() => { void loadCategories() })
onBeforeUnmount(() => {
  dismissToastKey(loadToastKey)
  categoriesController.abort()
  sitesController?.abort()
  if (searchTimer !== null) clearTimeout(searchTimer)
  if (searchController !== null) searchController.abort()
})
</script>

<template>
  <div class="relative flex h-full w-full min-h-0 overflow-hidden bg-[#161819] text-white">
    <!-- 移动端分类抽屉 -->
    <div v-if="showSidebar" class="absolute inset-0 z-30 md:hidden" @click="showSidebar = false">
      <div class="absolute inset-0 bg-black/50" />
      <aside
        class="absolute inset-y-0 left-0 flex w-[280px] animate-slideIn flex-col border-r border-transparent bg-[#1c1c1e]/95 backdrop-blur-xl"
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
              class="w-full rounded-xl border border-transparent bg-[#202324] py-2.5 pl-10 pr-3 text-[13px] text-white/90 outline-none placeholder:text-white/30 focus:border-[var(--accent)]/50"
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
            :class="category.id === activeCategoryId && !searchResults ? 'bg-[var(--accent)] text-[var(--accent-ink)] shadow-lg shadow-[var(--accent)]/20' : 'text-white/70 hover:bg-white/10 hover:text-white'"
            @click="selectCategory(category)"
          >
            <span class="flex min-w-0 items-center gap-3">
              <StudioIcon :name="categoryIcon(category.name, category.icon)" :size="18" />
              <span class="truncate text-[14px] font-medium">{{ getCategoryLabel(category.name) }}</span>
            </span>
            <span class="text-[12px] font-semibold opacity-50">{{ category.site_count }}</span>
          </button>
        </nav>
      </aside>
    </div>

    <!-- 桌面端侧栏 -->
    <aside class="hidden w-[260px] shrink-0 flex-col border-r border-transparent md:flex">
      <div class="p-5 pb-2">
        <div class="relative">
          <svg class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input
            v-model="searchQuery"
            type="search"
            :placeholder="t('explore.searchPlaceholder')"
            class="w-full rounded-xl border border-transparent bg-[#202324] py-2.5 pl-10 pr-4 text-[13px] text-white/90 shadow-inner outline-none transition-colors placeholder:text-white/30 hover:bg-[#2a2e30] focus:border-[var(--accent)]/50"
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
          :class="category.id === activeCategoryId && !searchResults ? 'bg-[var(--accent)] text-[var(--accent-ink)] shadow-lg shadow-[var(--accent)]/20' : 'text-white/70 hover:bg-white/10 hover:text-white'"
          @click="selectCategory(category)"
        >
          <span class="flex min-w-0 items-center gap-3">
            <StudioIcon
              :name="categoryIcon(category.name, category.icon)"
              :size="18"
              :class="category.id === activeCategoryId && !searchResults ? 'opacity-100' : 'opacity-80'"
            />
            <span class="truncate text-[14px] font-medium">{{ getCategoryLabel(category.name) }}</span>
          </span>
          <span class="text-[12px] font-semibold" :class="category.id === activeCategoryId && !searchResults ? 'text-[var(--accent-ink)]/60' : 'text-white/30'">{{ category.site_count }}</span>
        </button>
      </nav>
    </aside>

    <!-- 主面板 -->
    <section class="flex min-w-0 flex-1 flex-col">
      <!-- 移动端工具栏：抽屉按钮 + 行内搜索 -->
      <div class="flex items-center gap-2 border-b border-transparent px-3 py-2 md:hidden">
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
            class="w-full rounded-xl border border-transparent bg-[#202324] py-2 pl-9 pr-3 text-[13px] text-white/90 outline-none placeholder:text-white/30 focus:border-[var(--accent)]/50"
          />
        </div>
      </div>

      <!-- 移动端横向分类标签 -->
      <div class="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-transparent px-3 py-2 md:hidden">
        <button
          v-for="category in categories"
          :key="category.id"
          :data-explore-category="category.id"
          type="button"
          class="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] transition-colors"
          :class="category.id === activeCategoryId && !searchResults ? 'bg-[var(--accent)] font-semibold text-[var(--accent-ink)]' : 'bg-white/5 text-white/60'"
          @click="selectCategory(category)"
        >
          <StudioIcon :name="categoryIcon(category.name, category.icon)" :size="16" />
          {{ getCategoryLabel(category.name) }}
        </button>
      </div>

      <header class="flex items-center justify-between gap-3 border-b border-transparent px-4 py-3 md:px-6">
        <h1 class="flex min-w-0 items-center gap-2 text-base font-bold tracking-tight text-white md:text-xl">
          <StudioIcon
            v-if="!searchMode && activeCategory"
            :name="categoryIcon(activeCategory.name, activeCategory.icon)"
            :size="20"
          />
          <span class="truncate">{{ headerTitle }}</span>
        </h1>
        <div class="flex shrink-0 items-center gap-2">
          <button
            v-if="activeCategory && !searchMode"
            type="button"
            :disabled="folderAddedIds.has(activeCategory.id) || loadingCategories || sitesLoading || !!sitesError"
            class="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors md:px-3"
            :class="folderAddedIds.has(activeCategory.id) ? 'cursor-default border-green-500/25 bg-green-500/15 text-green-400' : 'cursor-pointer border-[var(--accent)]/20 bg-[var(--accent)]/10 text-[var(--accent)] hover:border-[var(--accent)]/40 hover:bg-[var(--accent)]/25'"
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
          <!-- 加载中 -->
          <div v-if="loading" class="flex h-64 items-center justify-center">
            <div class="h-8 w-8 animate-spin rounded-full border-[3px] border-transparent border-t-[var(--accent)]" />
          </div>

          <div v-else-if="loadError" class="flex h-64 flex-col items-center justify-center gap-3 text-center">
            <button
              type="button"
              class="rounded-full border border-transparent bg-white/10 px-4 py-1.5 text-[12px] text-white/70 hover:bg-white/20 hover:text-white"
              @click="retryLoad"
            >
              {{ t('common.retry') }}
            </button>
          </div>

          <!-- 空状态 -->
          <div v-else-if="categories.length === 0 || displaySites.length === 0" class="flex h-64 flex-col items-center justify-center text-center text-white/30">
            <StudioIcon :name="searchQuery ? 'search' : 'plug'" :size="56" class="mb-3" />
            <p class="text-[15px] font-medium text-white/40">{{ searchQuery ? t('explore.noResults') : t('explore.noData') }}</p>
            <p class="mt-2 text-[13px]">{{ searchQuery ? t('explore.searchPlaceholder') : t('explore.connectServer') }}</p>
          </div>

          <!-- 站点行 -->
          <div v-else class="flex w-full flex-col gap-1">
            <div
              v-for="site in visibleSites"
              :key="site.id"
              :data-explore-site="site.id"
              class="studio-list-row group flex cursor-pointer items-center px-3 py-2 active:scale-[0.99] md:px-4 md:py-2.5"
              @click="openSite(site)"
            >
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <ExploreSiteIcon :site="site" :favicon-base-url="faviconBaseUrl" />
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-[13px] font-semibold text-white/90 transition-colors group-hover:text-white">{{ site.title }}</span>
                  <span v-if="site.description" class="mt-0.5 truncate text-[11px] text-white/45">{{ site.description }}</span>
                  <span class="mt-0.5 truncate text-[11px] text-white/30">{{ site.url }}</span>
                  <span v-if="categoryOf(site)" class="mt-0.5 flex items-center gap-1 truncate text-[11px] text-white/35">
                    <StudioIcon :name="categoryIcon(categoryOf(site)!.name, categoryOf(site)!.icon)" :size="12" />
                    {{ getCategoryLabel(categoryOf(site)!.name) }}
                  </span>
                </span>
              </div>

              <div class="ml-2 flex shrink-0 items-center gap-1.5 opacity-100 transition-opacity duration-150 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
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
                  :class="addedSiteIds.has(site.id) || existingUrls.has(normalizeUrlForCompare(site.url)) ? 'cursor-default border-green-500/30 bg-green-500/20 text-green-400' : 'border-[var(--accent)]/25 bg-[var(--accent)]/15 text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--accent)]/90 hover:text-[var(--accent-ink)]'"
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
                class="rounded-full border border-transparent bg-white/5 px-4 py-1.5 text-[12px] text-white/50 hover:bg-white/10 hover:text-white"
                @click="loadMore"
              >
                {{ t('explore.loadMore') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 分页选择：Teleport 到 body，避免被窗口的 overflow-hidden 与 transform 裁剪。 -->
    <Teleport to="body">
      <div v-if="picker" class="fixed inset-0 z-[400]" @click="picker = null">
        <div
          class="context-menu-glass absolute w-[180px] animate-scaleIn rounded-xl p-1.5"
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
    </Teleport>
  </div>
</template>
