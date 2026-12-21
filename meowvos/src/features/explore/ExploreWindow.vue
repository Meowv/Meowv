<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
  watchEffect,
} from 'vue';
import { meowvOSApi } from '@/core/api';
import { getFaviconBaseUrl } from '@/shared/site-icons/icons';
import { UiIcon, categoryIcon } from '@/shared/icons';
import ExploreSiteIcon from './ExploreSiteIcon.vue';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { useCollapsibleSidebar } from '@/shared/ui/desktop-window/sidebar';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';
import { usePreferencesStore } from '@/features/preferences';
import { useDesktopStore } from '@/features/desktop';
import { DESKTOP_LIMITS } from '@/domain/desktop';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { exploreFolderTitleAction } from './exploreTitleAction';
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
} from './logic';
import type {
  ExploreSite,
  ExploreTranslate,
  PresetCategory,
  PresetSite,
  SearchResult,
} from './types';

/**
 * 收藏夹窗口**主体**。外框（标题栏、拖动、缩放、关闭）由 WindowHost 负责；
 * 本组件只渲染双栏预设站点浏览器，并把链接写入桌面 store。
 *
 * 公开目录读取走 MeowvOS API。完整分类列表在本地缓存，
 * 因此分类文件夹始终包含全部条目，包括尚未渲染到屏幕上的行。
 */

const props = defineProps<{ t: ExploreTranslate }>();
const t = props.t;
const root = useTemplateRef<HTMLElement>('root');
const {
  state: sidebarState,
  sidebarVisible,
  drawerVisible,
  sidebarId,
  closeDrawer,
} = useCollapsibleSidebar({ app: 'explore', root, narrowWidth: 600, menu: t });

const desktop = useDesktopStore();
const settings = usePreferencesStore();

// ---------------------------------------------------------------------------
// 状态
// ---------------------------------------------------------------------------
const categories = ref<PresetCategory[]>([]);
const loadingCategories = ref(true);
const categoriesError = ref<string | null>(null);
const activeCategoryId = ref('');

/** 按分类缓存。刻意放在 Vue 响应式之外：只有 `activeSites` 驱动渲染。 */
const siteCache = new Map<string, PresetSite[]>();
let sitesRequestSeq = 0;
const categoriesController = new AbortController();
let sitesController: AbortController | null = null;
const activeSites = ref<PresetSite[]>([]);
const sitesLoading = ref(false);
const sitesError = ref<string | null>(null);

const searchQuery = ref('');
const searchRetryToken = ref(0);
const searchResults = ref<SearchResult[] | null>(null);
const searchLoading = ref(false);
const searchError = ref<string | null>(null);

const visibleCount = ref(INITIAL_RENDER_COUNT);
const contentEl = ref<HTMLElement | null>(null);
const copiedSiteId = ref<string | null>(null);
const COPY_FEEDBACK_MS = 2000;
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

const addedSites = shallowRef<ReadonlyMap<string, string>>(new Map());
const categoryFolders = shallowRef<ReadonlyMap<string, string>>(new Map());

/** 目录行与桌面链接共用的 MeowvOS favicon 代理。 */
const faviconBaseUrl = computed(() => getFaviconBaseUrl());

interface PickerState {
  kind: 'site' | 'folder';
  site?: ExploreSite;
  category?: PresetCategory;
  x: number;
  y: number;
}
const picker = ref<PickerState | null>(null);

let searchTimer: ReturnType<typeof setTimeout> | null = null;
let searchController: AbortController | null = null;

// ---------------------------------------------------------------------------
// 派生状态
// ---------------------------------------------------------------------------
const activeCategory = computed<PresetCategory | null>(
  () =>
    categories.value.find((cat) => cat.id === activeCategoryId.value) ??
    categories.value[0] ??
    null,
);

const searchMode = computed(() => Boolean(searchQuery.value.trim()));
const loading = computed(
  () => loadingCategories.value || (searchMode.value ? searchLoading.value : sitesLoading.value),
);
const loadError = computed(
  () => categoriesError.value || (searchMode.value ? searchError.value : sitesError.value),
);
const loadToastKey = 'explore-load-error';

function retryLoad(): void {
  if (categoriesError.value) void loadCategories();
  else if (searchMode.value) searchRetryToken.value++;
  else if (activeCategory.value) void loadSitesForCategory(activeCategory.value.id);
}

watch(loadError, (message) => {
  if (message) {
    showToast(message, {
      kind: 'error',
      key: loadToastKey,
      action: { label: t('common.retry'), run: retryLoad },
    });
  } else {
    dismissToastKey(loadToastKey);
  }
});
const displaySites = computed<ExploreSite[]>(() => searchResults.value ?? activeSites.value);
const visibleSites = computed(() => visibleSlice(displaySites.value, visibleCount.value));
const hasMore = computed(() => visibleCount.value < displaySites.value.length);
const existingUrls = computed(() => collectExistingUrls(desktop.flatItems));
const addedSiteIds = computed(
  () =>
    new Set(
      [...addedSites.value]
        .filter(([, url]) => existingUrls.value.has(normalizeUrlForCompare(url)))
        .map(([id]) => id),
    ),
);
const folderAddedIds = computed(() => {
  const itemIds = new Set(desktop.flatItems.map((item) => item.id));
  return new Set(
    [...categoryFolders.value]
      .filter(([, folderId]) => itemIds.has(folderId))
      .map(([categoryId]) => categoryId),
  );
});
const pageCount = computed(() => desktop.visiblePages.length);

const headerTitle = computed(() => {
  if (searchMode.value) return t('explore.searchResults');
  if (activeCategory.value) return getCategoryLabel(activeCategory.value.name);
  return t('explore.title');
});

function getCategoryLabel(name: string): string {
  const key = categoryLabelKey(name);
  const translated = t(key);
  return translated === key ? name : translated;
}

function siteSubtitle(site: ExploreSite): string {
  if (site.description?.trim()) return site.description;
  try {
    return new URL(site.url).hostname;
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// 读取
// ---------------------------------------------------------------------------
async function loadCategories(): Promise<void> {
  loadingCategories.value = true;
  categoriesError.value = null;
  try {
    const data = await meowvOSApi.catalog.categories(categoriesController.signal);
    if (categoriesController.signal.aborted) return;
    const list = sortBySortOrder(data?.categories ?? []);
    categories.value = list;
    activeCategoryId.value = list[0]?.id ?? '';
    if (list.length > 0) {
      await loadSitesForCategory(list[0]!.id);
    } else {
      activeSites.value = [];
    }
  } catch (error) {
    if (!categoriesController.signal.aborted && !isAbortError(error)) {
      categories.value = [];
      activeSites.value = [];
      categoriesError.value = t('explore.categoriesError');
    }
  } finally {
    loadingCategories.value = false;
  }
}

async function loadSitesForCategory(categoryId: string): Promise<void> {
  const requestSeq = ++sitesRequestSeq;
  sitesController?.abort();
  sitesController = null;
  const cached = siteCache.get(categoryId);
  if (cached) {
    activeSites.value = cached;
    sitesLoading.value = false;
    sitesError.value = null;
    return;
  }

  const controller = new AbortController();
  sitesController = controller;
  activeSites.value = [];
  sitesLoading.value = true;
  sitesError.value = null;
  try {
    const data = await meowvOSApi.catalog.sites(categoryId, controller.signal);
    if (controller.signal.aborted) return;
    const sites = sortBySortOrder(data?.sites ?? []);
    siteCache.set(categoryId, sites);
    if (requestSeq === sitesRequestSeq && activeCategoryId.value === categoryId) {
      activeSites.value = sites;
    }
  } catch (error) {
    if (!controller.signal.aborted && !isAbortError(error)) {
      siteCache.delete(categoryId);
      if (requestSeq === sitesRequestSeq && activeCategoryId.value === categoryId) {
        activeSites.value = [];
        sitesError.value = t('explore.sitesError');
      }
    }
  } finally {
    if (requestSeq === sitesRequestSeq) sitesLoading.value = false;
  }
}

function selectCategory(category: PresetCategory): void {
  closeDrawer();
  if (
    activeCategoryId.value === category.id &&
    searchResults.value === null &&
    !searchQuery.value.trim()
  )
    return;
  activeCategoryId.value = category.id;
  searchQuery.value = '';
  searchResults.value = null;
  searchError.value = null;
  visibleCount.value = INITIAL_RENDER_COUNT;
  picker.value = null;
  if (contentEl.value) contentEl.value.scrollTop = 0;
  void loadSitesForCategory(category.id);
}

watch([searchQuery, searchRetryToken], ([query]) => {
  if (searchTimer !== null) clearTimeout(searchTimer);
  if (searchController !== null) {
    searchController.abort();
    searchController = null;
  }

  const q = query.trim();
  if (!q) {
    searchResults.value = null;
    searchError.value = null;
    searchLoading.value = false;
    visibleCount.value = INITIAL_RENDER_COUNT;
    return;
  }

  searchLoading.value = true;
  searchError.value = null;
  searchTimer = setTimeout(() => {
    const controller = new AbortController();
    searchController = controller;
    meowvOSApi.catalog
      .search(q, SEARCH_LIMIT, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        searchResults.value = data.results;
        visibleCount.value = INITIAL_RENDER_COUNT;
        if (contentEl.value) contentEl.value.scrollTop = 0;
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        searchResults.value = [];
        searchError.value = t('explore.searchError');
      })
      .finally(() => {
        if (!controller.signal.aborted) searchLoading.value = false;
      });
  }, SEARCH_DEBOUNCE_MS);
});

function onScroll(): void {
  const el = contentEl.value;
  if (!el || !hasMore.value) return;
  if (shouldLoadMore(el.scrollHeight, el.scrollTop, el.clientHeight)) {
    visibleCount.value = nextVisibleCount(visibleCount.value, displaySites.value.length);
  }
}

function loadMore(): void {
  visibleCount.value = nextVisibleCount(visibleCount.value, displaySites.value.length);
}

// ---------------------------------------------------------------------------
// 写入 —— 每次变更先快照，以便撤销
// ---------------------------------------------------------------------------
function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function canAddToPage(pageIndex: number, incoming: number): boolean {
  if (exceedsItemLimit(desktop.itemCount, incoming, DESKTOP_LIMITS.maxItems)) {
    showToast(t('explore.desktopFull'), { kind: 'error' });
    return false;
  }
  // `visiblePages` 含虚拟尾页；只有在不超过 maxPages 时才能持久化。
  if (
    pageIndex >= desktop.layout.pages.length &&
    desktop.layout.pages.length >= DESKTOP_LIMITS.maxPages
  ) {
    showToast(t('explore.pageFull'), { kind: 'error' });
    return false;
  }
  return true;
}

function addOneSite(site: ExploreSite, pageIndex: number): void {
  if (!isAllowedLinkUrl(site.url)) {
    showToast(t('explore.unsafeUrl'), { kind: 'warning' });
    return;
  }
  if (existingUrls.value.has(normalizeUrlForCompare(site.url))) {
    showToast(t('explore.alreadyOnDesktop'), { kind: 'warning' });
    return;
  }
  if (!canAddToPage(pageIndex, 1)) return;

  desktop.saveSnapshot();
  const duplicate = desktop.addItem(makeSiteItem(site, uniqueId('preset')), pageIndex);
  if (duplicate) {
    showToast(t('explore.alreadyOnDesktop'), { kind: 'warning' });
    return;
  }
  addedSites.value = new Map(addedSites.value).set(site.id, site.url);
  showToast(t('explore.added'), { kind: 'success' });
}

function addCategoryAsFolder(category: PresetCategory, pageIndex: number): void {
  const sites = siteCache.get(category.id);
  if (!sites || sitesLoading.value || sitesError.value) return;
  const { fresh, duplicates } = partitionSites(sites, existingUrls.value);
  const safe = fresh.filter((site) => isAllowedLinkUrl(site.url));
  const unsafeCount = fresh.length - safe.length;

  if (safe.length === 0) {
    showToast(unsafeCount > 0 ? t('explore.unsafeUrl') : t('explore.alreadyOnDesktop'), {
      kind: 'warning',
    });
    return;
  }
  if (!canAddToPage(pageIndex, 1 + safe.length)) return;

  desktop.saveSnapshot();
  const { folder } = makeCategoryFolder({
    sites: safe,
    existingUrls: existingUrls.value,
    displayName: getCategoryLabel(category.name),
    folderId: uniqueId('folder-explore'),
    childId: () => uniqueId('preset'),
  });
  desktop.addItem(folder, pageIndex);
  categoryFolders.value = new Map(categoryFolders.value).set(category.id, folder.id);

  const skipped = duplicates.length + unsafeCount;
  const addedText = t('explore.addedCount', { count: safe.length });
  showToast(
    skipped > 0
      ? `${addedText} · ${t('explore.skippedDuplicates', { count: skipped })}`
      : addedText,
    { kind: 'success' },
  );
}

function openPicker(
  event: MouseEvent,
  state: Pick<PickerState, 'kind' | 'site' | 'category'>,
): void {
  if (pageCount.value <= 1) {
    applyAdd(state, 0);
    return;
  }
  const menuHeight = pageCount.value * 36 + 52;
  const anchor =
    event.currentTarget instanceof HTMLElement ? event.currentTarget.getBoundingClientRect() : null;
  const x = event.detail || !anchor ? event.clientX : anchor.left;
  const y = event.detail || !anchor ? event.clientY : anchor.bottom;
  picker.value = {
    ...state,
    x: Math.max(8, Math.min(x, window.innerWidth - 190)),
    y: Math.max(8, Math.min(y, window.innerHeight - menuHeight)),
  };
}

function applyAdd(state: Pick<PickerState, 'kind' | 'site' | 'category'>, pageIndex: number): void {
  if (state.kind === 'site' && state.site) addOneSite(state.site, pageIndex);
  if (state.kind === 'folder' && state.category) addCategoryAsFolder(state.category, pageIndex);
}

function choosePage(pageIndex: number): void {
  const state = picker.value;
  picker.value = null;
  if (!state) return;
  applyAdd(state, pageIndex);
}

function openSite(site: ExploreSite): void {
  if (!isAllowedLinkUrl(site.url)) {
    showToast(t('explore.unsafeUrl'), { kind: 'warning' });
    return;
  }
  if (settings.linkOpenMode === 'same-tab') window.location.assign(site.url);
  else window.open(site.url, '_blank', 'noopener,noreferrer');
}

async function copyUrl(site: ExploreSite): Promise<void> {
  try {
    await navigator.clipboard.writeText(site.url);
    copiedSiteId.value = site.id;
    if (copiedTimer !== null) clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      copiedTimer = null;
      copiedSiteId.value = null;
    }, COPY_FEEDBACK_MS);
  } catch {
    showToast(t('explore.copyFailed'), { kind: 'error' });
  }
}

const folderTitle = exploreFolderTitleAction();
const openFolderTitle = (event: MouseEvent): void => {
  const category = activeCategory.value;
  if (!category || searchMode.value) return;
  openPicker(event, { kind: 'folder', category });
};
folderTitle.open = openFolderTitle;
watchEffect(() => {
  const category = activeCategory.value;
  const visible = !!category && !searchMode.value;
  const added = !!category && folderAddedIds.value.has(category.id);
  folderTitle.visible = visible;
  folderTitle.added = added;
  folderTitle.disabled =
    !visible || added || loadingCategories.value || sitesLoading.value || !!sitesError.value;
  folderTitle.label = t(added ? 'explore.folderAdded' : 'explore.addCategoryAsFolder');
});

onMounted(() => {
  void loadCategories();
});
onBeforeUnmount(() => {
  dismissToastKey(loadToastKey);
  categoriesController.abort();
  sitesController?.abort();
  if (searchTimer !== null) clearTimeout(searchTimer);
  if (searchController !== null) searchController.abort();
  if (copiedTimer !== null) {
    clearTimeout(copiedTimer);
    copiedTimer = null;
  }
  if (folderTitle.open === openFolderTitle) {
    folderTitle.open = () => {};
    folderTitle.visible = false;
    folderTitle.disabled = true;
  }
});
</script>

<template>
  <div
    ref="root"
    class="desktop-split"
    :data-sidebar="sidebarVisible"
    :data-narrow="sidebarState.narrow ? '' : undefined"
  >
    <div class="desktop-split-columns explore-columns desktop-split-columns--collapsible">
      <button
        v-if="drawerVisible"
        type="button"
        class="desktop-sidebar-backdrop"
        :aria-label="t('common.hideSidebar')"
        @click="closeDrawer"
      />
      <aside
        v-show="sidebarVisible"
        :id="sidebarId"
        class="desktop-sidebar"
        :aria-label="t('common.sidebar')"
        :inert="sidebarVisible ? undefined : true"
      >
        <DesktopSearch
          v-model="searchQuery"
          :label="t('explore.searchPlaceholder')"
          :clear-label="t('common.clearSearch')"
        />
        <nav
          v-reveal-scrollbar
          class="desktop-nav desktop-app-scroll explore-nav"
          :aria-label="t('explore.title')"
        >
          <DesktopSidebarItem
            v-for="category in categories"
            :key="category.id"
            :data-explore-category="category.id"
            :selected="category.id === activeCategoryId && !searchMode"
            @click="selectCategory(category)"
          >
            <UiIcon :name="categoryIcon(category.name, category.icon)" :size="18" />
            <span class="min-w-0 flex-1 truncate">{{ getCategoryLabel(category.name) }}</span>
            <span class="desktop-caption tabular-nums">{{ category.site_count }}</span>
          </DesktopSidebarItem>
        </nav>
      </aside>

      <section class="desktop-split-main flex min-h-0 min-w-0 flex-col">
        <header class="explore-header">
          <div class="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h1 class="desktop-content-title min-w-0 truncate">{{ headerTitle }}</h1>
            <span v-if="!loading && !loadError" class="desktop-caption whitespace-nowrap"
              >{{ displaySites.length }} {{ t('explore.sites') }}</span
            >
          </div>
        </header>

        <div
          v-reveal-scrollbar
          ref="contentEl"
          class="explore-scroll desktop-app-scroll flex-1"
          @scroll.passive="onScroll"
        >
          <div
            v-if="loading"
            class="grid h-32 place-items-center"
            role="status"
            :aria-label="t('common.loading')"
          >
            <div
              class="size-6 animate-spin rounded-full border-[3px] border-transparent border-t-[var(--meowv-os-accent)]"
            />
          </div>
          <div v-else-if="loadError" class="grid h-32 place-items-center">
            <button
              type="button"
              class="desktop-app-button explore-folder-button"
              @click="retryLoad"
            >
              {{ t('common.retry') }}
            </button>
          </div>
          <div
            v-else-if="!displaySites.length"
            class="desktop-caption flex h-32 flex-col items-center justify-center gap-2 text-center"
          >
            <UiIcon :name="searchMode ? 'search' : 'plug'" :size="32" />
            {{ searchMode ? t('explore.noResults') : t('explore.noData') }}
          </div>

          <Transition v-else name="explore-list">
            <div :key="searchMode ? 'search' : activeCategoryId" class="explore-list">
              <div
                v-for="site in visibleSites"
                :key="site.id"
                :data-explore-site="site.id"
                class="explore-site"
              >
                <a
                  class="explore-site-link"
                  :href="isAllowedLinkUrl(site.url) ? site.url : undefined"
                  :title="site.url"
                  :tabindex="isAllowedLinkUrl(site.url) ? undefined : 0"
                  @click.prevent="openSite(site)"
                >
                  <ExploreSiteIcon :site="site" :favicon-base-url="faviconBaseUrl" />
                  <span class="min-w-0">
                    <span class="block truncate text-sm font-semibold">{{ site.title }}</span>
                    <span class="desktop-caption block truncate">{{ siteSubtitle(site) }}</span>
                  </span>
                </a>
                <span
                  v-if="'category_name' in site"
                  class="desktop-caption explore-site-category truncate"
                  >{{ getCategoryLabel(site.category_name) }}</span
                >

                <div class="explore-site-actions">
                  <button
                    type="button"
                    class="desktop-app-button desktop-app-button--icon"
                    :class="{ 'explore-copy-done': copiedSiteId === site.id }"
                    :aria-label="
                      copiedSiteId === site.id ? t('explore.copied') : t('explore.copyUrl')
                    "
                    :title="copiedSiteId === site.id ? t('explore.copied') : t('explore.copyUrl')"
                    @click="copyUrl(site)"
                  >
                    <UiIcon :name="copiedSiteId === site.id ? 'confirm' : 'copy'" :size="18" />
                  </button>
                  <button
                    type="button"
                    class="desktop-app-button desktop-app-button--icon"
                    :aria-label="t('explore.open')"
                    :title="t('explore.open')"
                    @click="openSite(site)"
                  >
                    <UiIcon name="open-external" :size="18" />
                  </button>
                  <button
                    type="button"
                    class="desktop-app-button desktop-app-button--icon"
                    :disabled="
                      addedSiteIds.has(site.id) ||
                      existingUrls.has(normalizeUrlForCompare(site.url))
                    "
                    :aria-label="
                      addedSiteIds.has(site.id)
                        ? t('explore.added')
                        : existingUrls.has(normalizeUrlForCompare(site.url))
                          ? t('explore.alreadyOnDesktop')
                          : t('explore.addToDesktop')
                    "
                    @click="openPicker($event, { kind: 'site', site })"
                  >
                    <UiIcon
                      :name="existingUrls.has(normalizeUrlForCompare(site.url)) ? 'confirm' : 'add'"
                      :size="18"
                    />
                  </button>
                </div>
              </div>

              <div v-if="hasMore" class="flex justify-center py-2">
                <button type="button" class="desktop-app-button" @click="loadMore">
                  {{ t('explore.loadMore') }}
                </button>
              </div>
            </div>
          </Transition>
        </div>
      </section>
    </div>

    <!-- 分页选择：Teleport 到 body，避免被窗口的 overflow-hidden 与 transform 裁剪。 -->
    <Teleport to="body">
      <div v-if="picker" class="fixed inset-0 z-[400]" @click="picker = null">
        <div
          class="context-menu-glass meowv-os-scrollbar absolute max-h-[calc(100dvh_-_16px)] w-[180px] animate-scaleIn overflow-y-auto rounded-xl p-1.5"
          :style="{ left: `${picker.x}px`, top: `${picker.y}px` }"
          @click.stop
        >
          <div
            class="px-2.5 py-1.5 text-(length:--text-micro-size) font-semibold uppercase tracking-wide text-[var(--text-muted)]"
          >
            {{ t('explore.choosePage') }}
          </div>
          <button
            v-for="index in pageCount"
            :key="index"
            type="button"
            class="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-(length:--text-caption-size) text-[var(--text-secondary)] hover:bg-[var(--meowv-os-hover)] hover:text-[var(--text)]"
            @click="choosePage(index - 1)"
          >
            <span
              class="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[var(--meowv-os-hover)] text-[10px] font-bold text-[var(--text-muted)]"
              >{{ index }}</span
            >
            {{ t('explore.addToPage', { page: index }) }}
          </button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.explore-header {
  display: flex;
  min-height: var(--desktop-search-height);
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.explore-folder-button {
  background: var(--meowv-os-tile);
}
.explore-copy-done {
  color: var(--meowv-os-accent);
}
.explore-list-enter-active {
  transition: opacity var(--duration-normal) var(--ease-out);
}
.explore-list-enter-from {
  opacity: 0;
}
.explore-site {
  display: flex;
  align-items: center;
  border-radius: 10px;
  transition: background var(--duration-fast);
}
.explore-site:hover,
.explore-site:focus-within {
  background: var(--meowv-os-accent-hover);
}
.explore-site-link {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 62px;
  padding-inline: 8px;
  border-radius: 10px;
}
.explore-site-category {
  max-width: 25%;
  padding-inline: 4px;
}
.explore-site-actions {
  display: flex;
  flex: none;
  gap: 2px;
  padding-inline-end: 4px;
  transition: opacity var(--duration-normal);
}
@media (hover: hover) and (pointer: fine) {
  .explore-site:not(:hover, :focus-within) .explore-site-actions {
    opacity: 0;
  }
}
@container (max-width: 600px) {
  .explore-columns {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  .explore-nav {
    display: flex;
    padding-bottom: 4px;
  }
  .explore-nav .desktop-nav-item {
    flex: none;
    width: auto;
    white-space: nowrap;
  }
}
@container (max-width: 425px) {
  .explore-site-category {
    display: none;
  }
}
</style>
