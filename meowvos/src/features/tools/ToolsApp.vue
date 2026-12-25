<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
  type Component,
  type ShallowRef,
} from 'vue';
import type { Delivery } from './index';
import TaskSwitch from './components/TaskSwitch.vue';
import { UiIcon } from '@/shared/icons';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { useCollapsibleSidebar } from '@/shared/ui/desktop-window/sidebar';
import { useWindowCommands } from '@/shared/windows/commands';
import type { Translate } from '@/i18n';
import { catalog, categories, search, type Tool } from './catalog';
import { recordRecent, toggleFavorite, useToolUsage } from './session/usage';
import './styles/tools.css';

const props = defineProps<{
  t: Translate;
  inbox?: ShallowRef<Delivery | undefined>;
  register: (guard?: () => boolean) => void;
  visible: boolean;
  isForeground?: () => boolean;
}>();

type Page = 'home' | 'recent' | 'favorites' | 'tool';
type Session = { tool: Tool; view: Component; action: string };

const root = ref<HTMLElement>(),
  toolView = ref<HTMLElement>(),
  query = ref(''),
  searchActive = ref(false),
  page = ref<Page>('home'),
  active = ref(''),
  loading = ref(false),
  error = ref('');
const heavy = shallowRef<Session>(),
  light = shallowRef<Session>(),
  pending = shallowRef<Session>(),
  switching = shallowRef<{ tool: Tool; action: string; file?: File }>(),
  incoming = shallowRef<File>();
const incomingTarget = ref('');
const drafts = reactive<Record<string, Record<string, string>>>({});
const dirty = reactive(new Set<string>());
const front = computed(() => props.visible && (props.isForeground?.() ?? true));

const {
  state: sidebarState,
  sidebarVisible,
  drawerVisible,
  sidebarId,
  closeDrawer,
} = useCollapsibleSidebar({ app: 'tools', root, narrowWidth: 560, menu: props.t });

const usage = useToolUsage();
const favorites = computed(() => new Set(usage.value.data.value.favorites));
const recentTools = computed(() =>
  usage.value.data.value.recent
    .map((id) => catalog.find((tool) => tool.id === id))
    .filter((tool): tool is Tool => !!tool),
);
const favoriteTools = computed(() => catalog.filter((tool) => favorites.value.has(tool.id)));

const isSearching = computed(() => searchActive.value && query.value.trim().length > 0);
const results = computed(() => search(query.value));
const matchedIds = computed(() => new Set(results.value.map((row) => row.tool.id)));
const navGroups = computed(() =>
  categories
    .map((group) => ({
      ...group,
      tools: catalog.filter(
        (tool) =>
          tool.category === group.id && (!isSearching.value || matchedIds.value.has(tool.id)),
      ),
    }))
    .filter((group) => group.tools.length),
);
const browseGroups = computed(() =>
  categories.map((group) => ({
    ...group,
    tools: catalog.filter((tool) => tool.category === group.id),
  })),
);
const sessions = computed(() =>
  [heavy.value, light.value, pending.value].filter((item): item is Session => !!item),
);
const current = computed(() => sessions.value.find((item) => item.tool.id === active.value));
const showingTool = computed(() => !isSearching.value && page.value === 'tool');

const pageHeading = computed(() =>
  page.value === 'recent'
    ? props.t('tools.recent')
    : page.value === 'favorites'
      ? props.t('tools.favorites')
      : props.t('tools.heading'),
);
const pageSubtitle = computed(() =>
  page.value === 'recent'
    ? props.t('tools.recentHint')
    : page.value === 'favorites'
      ? props.t('tools.favoriteHint')
      : props.t('tools.subtitle'),
);

watch(query, (value) => {
  searchActive.value = !!value.trim();
});

function searchInput() {
  return root.value?.querySelector<HTMLInputElement>('.tools-search input[type="search"]');
}
function close() {
  return !dirty.size || window.confirm('关闭将丢弃工具中未保存的内容，确定关闭？');
}
function unload(e: BeforeUnloadEvent) {
  if (dirty.size) {
    e.preventDefault();
    e.returnValue = true;
  }
}
onMounted(() => {
  props.register(close);
  window.addEventListener('beforeunload', unload);
  if (sidebarVisible.value && !sidebarState.narrow) searchInput()?.focus({ preventScroll: true });
});
onBeforeUnmount(() => {
  props.register();
  window.removeEventListener('beforeunload', unload);
});

function isFavorite(id: string) {
  return favorites.value.has(id);
}
function toggleFav(id: string) {
  void usage.value.update((prev) => toggleFavorite(prev, id));
}
function go(next: Exclude<Page, 'tool'>) {
  searchActive.value = false;
  page.value = next;
  if (drawerVisible.value) closeDrawer();
}
function onSearchFocus() {
  if (query.value.trim()) searchActive.value = true;
}
function searchKey(e: KeyboardEvent) {
  if (e.isComposing) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    e.preventDefault();
    query.value = '';
    searchActive.value = false;
  } else if (e.key === 'Enter' && results.value.length) {
    e.preventDefault();
    const first = results.value[0];
    void open(first.tool, first.action);
  }
}
function key(e: KeyboardEvent) {
  if (!front.value || e.isComposing || e.defaultPrevented) return;
  if (switching.value && e.key === 'Escape') {
    e.stopPropagation();
    e.preventDefault();
    choose('cancel');
  }
}

function choose(choice: 'cancel' | 'return' | 'discard') {
  const request = switching.value;
  switching.value = undefined;
  if (!request) return;
  if (choice === 'discard') void open(request.tool, request.action, request.file, true);
  else if (choice === 'return' && heavy.value) {
    page.value = 'tool';
    active.value = heavy.value.tool.id;
    void nextTick(() => toolView.value?.focus({ preventScroll: true }));
  }
}
function received(success: boolean) {
  incoming.value = undefined;
  if (!pending.value) return;
  if (success) {
    dirty.delete('image');
    heavy.value = pending.value;
    active.value = 'pdf';
    page.value = 'tool';
  } else {
    dirty.delete('pdf');
    error.value = 'PDF 接收失败，已保留图片。';
  }
  pending.value = undefined;
}
const textTargets = new Set([
  'json',
  'text-json-diff',
  'encoding-converter',
  'simplified-traditional-converter',
]);
watch(
  () => props.inbox?.value,
  (delivery) => {
    if (!delivery || !props.inbox) return;
    props.inbox.value = undefined;
    const tool = catalog.find((item) => item.id === delivery.target);
    if (!tool) return;
    if (textTargets.has(tool.id)) {
      void deliverText(tool, delivery.file);
      return;
    }
    if (heavy.value?.tool === tool && !confirm('追加到现有工作区？')) return;
    void open(tool, delivery.target === 'qr-code' ? '二维码识别' : '', delivery.file);
  },
  { immediate: true },
);
async function deliverText(tool: Tool, file: File) {
  if (file.size > 4 * 1024 ** 2) {
    error.value = '文本文件超过 4 MiB 上限';
    return;
  }
  try {
    const text = await file.text();
    const draft = (drafts[tool.id] ??= {});
    if (draft.text && !confirm(`当前「${tool.title}」草稿非空，替换为文件内容？`)) return;
    draft.text = text;
    error.value = '';
    await open(tool);
  } catch {
    error.value = '读取投递文件失败';
  }
}
async function handoff(file: File) {
  if (!confirm('将生成的 PDF 交给 PDF 工具后会释放图片工作区，继续吗？')) return;
  if (loading.value || pending.value) return;
  loading.value = true;
  error.value = '';
  const tool = catalog.find((item) => item.id === 'pdf')!;
  try {
    const view = (await tool.load()).default;
    drafts.pdf ??= {};
    incomingTarget.value = 'pdf';
    incoming.value = file;
    pending.value = { tool, view, action: '' };
  } catch {
    error.value = 'PDF 工具加载失败，已保留图片。';
  } finally {
    loading.value = false;
  }
}
async function open(tool: Tool, action = '', file?: File, discard = false) {
  if (loading.value || pending.value || switching.value) return;
  const previous = heavy.value?.tool.id;
  if (!discard && tool.heavy && previous && previous !== tool.id && dirty.has(previous)) {
    switching.value = { tool, action, file };
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const view = (await tool.load()).default;
    drafts[tool.id] ??= {};
    if (tool.heavy && previous && previous !== tool.id) dirty.delete(previous);
    if (file) {
      incomingTarget.value = tool.id;
      incoming.value = file;
    }
    const target = tool.heavy ? heavy : light;
    if (tool.heavy) light.value = undefined;
    target.value = { tool, view, action };
    active.value = tool.id;
    page.value = 'tool';
    searchActive.value = false;
    void usage.value.update((prev) => recordRecent(prev, tool.id));
    if (drawerVisible.value) closeDrawer();
    await nextTick();
    toolView.value?.focus({ preventScroll: true });
  } catch {
    error.value = '加载失败，请重新选择工具。';
  } finally {
    loading.value = false;
  }
}

useWindowCommands(
  () => [
    {
      id: 'view.tools-search',
      section: 'view' as const,
      label: props.t('tools.search'),
      icon: 'search' as const,
      invoke: () => searchInput()?.focus({ preventScroll: true }),
    },
  ],
  () => `${page.value}:${active.value}:${isSearching.value}`,
  () =>
    isSearching.value
      ? props.t('tools.search')
      : page.value === 'tool'
        ? (current.value?.tool.title ?? props.t('tools.title'))
        : pageHeading.value,
);
</script>

<template>
  <section
    ref="root"
    class="toolbox desktop-split"
    :data-sidebar="sidebarVisible"
    :data-narrow="sidebarState.narrow ? '' : undefined"
    @keydown="key"
  >
    <div class="desktop-split-columns desktop-split-columns--collapsible tools-layout">
      <Transition name="sidebar-scrim">
        <button
          v-if="drawerVisible"
          type="button"
          class="desktop-sidebar-backdrop"
          tabindex="-1"
          :aria-label="t('common.hideSidebar')"
          @click="closeDrawer"
        />
      </Transition>

      <aside
        :id="sidebarId"
        :data-sidebar-motion="sidebarState.narrow ? 'drawer' : 'reveal'"
        :inert="sidebarVisible ? undefined : true"
        class="desktop-sidebar tools-sidebar"
        :aria-label="t('tools.title')"
      >
        <div class="tools-search" @focusin="onSearchFocus">
          <DesktopSearch
            v-model="query"
            :label="t('tools.search')"
            :clear-label="t('common.clearSearch')"
            @keydown="searchKey"
          />
        </div>
        <nav
          v-reveal-scrollbar
          class="desktop-nav desktop-app-scroll tools-nav"
          :aria-label="t('tools.title')"
        >
          <DesktopSidebarItem
            class="tools-nav-item"
            :selected="page === 'home' && !isSearching"
            @click="go('home')"
          >
            <UiIcon name="house" :size="17" />
            <span class="min-w-0 flex-1 truncate">{{ t('tools.home') }}</span>
          </DesktopSidebarItem>
          <DesktopSidebarItem
            class="tools-nav-item"
            :selected="page === 'recent' && !isSearching"
            @click="go('recent')"
          >
            <UiIcon name="clock" :size="17" />
            <span class="min-w-0 flex-1 truncate">{{ t('tools.recent') }}</span>
          </DesktopSidebarItem>
          <DesktopSidebarItem
            class="tools-nav-item"
            :selected="page === 'favorites' && !isSearching"
            @click="go('favorites')"
          >
            <UiIcon name="star" :size="17" />
            <span class="min-w-0 flex-1 truncate">{{ t('tools.favorites') }}</span>
          </DesktopSidebarItem>

          <template v-for="group in navGroups" :key="group.id">
            <h2 class="tools-nav-heading">{{ t(group.labelKey) }}</h2>
            <DesktopSidebarItem
              v-for="tool in group.tools"
              :key="tool.id"
              class="tools-nav-item tools-tool-nav"
              :data-tool-id="tool.id"
              :selected="page === 'tool' && active === tool.id && !isSearching"
              @click="open(tool)"
            >
              <UiIcon :name="tool.icon" :size="17" />
              <span class="min-w-0 flex-1 truncate">{{ tool.title }}</span>
              <span
                v-if="dirty.has(tool.id)"
                class="tools-dirty-dot"
                aria-label="未保存"
                title="有未保存的内容"
              />
            </DesktopSidebarItem>
          </template>
          <p v-if="isSearching && !navGroups.length" class="desktop-caption tools-nav-empty">
            {{ t('tools.emptySearch') }}
          </p>
        </nav>
      </aside>

      <div :inert="drawerVisible || undefined" class="desktop-split-main tools-content">
        <div class="tools-stage">
          <!-- 操作级搜索结果 -->
          <div
            v-if="isSearching"
            v-reveal-scrollbar
            class="tools-page desktop-app-scroll tools-search-results"
          >
            <header class="tools-page-header">
              <h1 class="desktop-content-title">{{ t('tools.search') }}</h1>
              <span class="desktop-caption tabular-nums">{{ results.length }}</span>
            </header>
            <div v-if="results.length" class="tools-grid">
              <div v-for="row in results" :key="row.tool.id + ':' + row.action" class="tools-card">
                <button type="button" class="tools-card-open" @click="open(row.tool, row.action)">
                  <span class="tools-card-icon"><UiIcon :name="row.tool.icon" :size="20" /></span>
                  <span class="tools-card-text">
                    <strong>{{ row.action || row.label }}</strong>
                    <small>{{
                      row.action ? row.tool.title : t('tools.desc.' + row.tool.id)
                    }}</small>
                  </span>
                </button>
                <button
                  type="button"
                  class="tools-fav-btn"
                  :aria-pressed="isFavorite(row.tool.id)"
                  :aria-label="
                    (isFavorite(row.tool.id) ? t('tools.removeFavorite') : t('tools.addFavorite')) +
                    '：' +
                    row.tool.title
                  "
                  :title="
                    isFavorite(row.tool.id) ? t('tools.removeFavorite') : t('tools.addFavorite')
                  "
                  @click="toggleFav(row.tool.id)"
                >
                  <UiIcon :name="isFavorite(row.tool.id) ? 'star-filled' : 'star'" :size="15" />
                </button>
              </div>
            </div>
            <div v-else class="tools-empty">
              <UiIcon name="search" :size="26" />
              <p>{{ t('tools.emptySearch') }}</p>
              <button type="button" @click="query = ''">{{ t('common.clearSearch') }}</button>
            </div>
          </div>

          <!-- 首页 / 最近使用 / 我的收藏 -->
          <div
            v-show="!isSearching && page !== 'tool'"
            v-reveal-scrollbar
            class="tools-page desktop-app-scroll"
          >
            <header class="tools-page-header tools-home-header">
              <div>
                <h1 class="tools-page-title">{{ pageHeading }}</h1>
                <p class="desktop-caption">{{ pageSubtitle }}</p>
              </div>
            </header>

            <template v-if="page === 'home'">
              <section v-for="group in browseGroups" :key="group.id" class="tools-section">
                <h2 class="tools-group-title">{{ t(group.labelKey) }}</h2>
                <div class="tools-grid">
                  <div v-for="tool in group.tools" :key="tool.id" class="tools-card">
                    <button
                      type="button"
                      class="tools-card-open"
                      :data-card-tool="tool.id"
                      @click="open(tool)"
                    >
                      <span class="tools-card-icon"><UiIcon :name="tool.icon" :size="20" /></span>
                      <span class="tools-card-text">
                        <strong>
                          {{ tool.title }}
                          <span v-if="dirty.has(tool.id)" class="tools-continue">{{
                            t('tools.continue')
                          }}</span>
                        </strong>
                        <small>{{ t('tools.desc.' + tool.id) }}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      class="tools-fav-btn"
                      :aria-pressed="isFavorite(tool.id)"
                      :aria-label="
                        (isFavorite(tool.id) ? t('tools.removeFavorite') : t('tools.addFavorite')) +
                        '：' +
                        tool.title
                      "
                      :title="
                        isFavorite(tool.id) ? t('tools.removeFavorite') : t('tools.addFavorite')
                      "
                      @click="toggleFav(tool.id)"
                    >
                      <UiIcon :name="isFavorite(tool.id) ? 'star-filled' : 'star'" :size="15" />
                    </button>
                  </div>
                </div>
              </section>
            </template>

            <template v-else>
              <div
                v-if="page === 'recent' ? recentTools.length : favoriteTools.length"
                class="tools-grid"
              >
                <div
                  v-for="tool in page === 'recent' ? recentTools : favoriteTools"
                  :key="tool.id"
                  class="tools-card"
                >
                  <button
                    type="button"
                    class="tools-card-open"
                    :data-card-tool="tool.id"
                    @click="open(tool)"
                  >
                    <span class="tools-card-icon"><UiIcon :name="tool.icon" :size="20" /></span>
                    <span class="tools-card-text">
                      <strong>
                        {{ tool.title }}
                        <span v-if="dirty.has(tool.id)" class="tools-continue">{{
                          t('tools.continue')
                        }}</span>
                      </strong>
                      <small>{{ t('tools.desc.' + tool.id) }}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    class="tools-fav-btn"
                    :aria-pressed="isFavorite(tool.id)"
                    :aria-label="
                      (isFavorite(tool.id) ? t('tools.removeFavorite') : t('tools.addFavorite')) +
                      '：' +
                      tool.title
                    "
                    :title="
                      isFavorite(tool.id) ? t('tools.removeFavorite') : t('tools.addFavorite')
                    "
                    @click="toggleFav(tool.id)"
                  >
                    <UiIcon :name="isFavorite(tool.id) ? 'star-filled' : 'star'" :size="15" />
                  </button>
                </div>
              </div>
              <div v-else class="tools-empty">
                <UiIcon :name="page === 'recent' ? 'clock' : 'star'" :size="26" />
                <p>{{ t(page === 'recent' ? 'tools.emptyRecent' : 'tools.emptyFavorites') }}</p>
                <button type="button" @click="go('home')">{{ t('tools.browseAll') }}</button>
              </div>
            </template>
          </div>

          <!-- 工具工作区：保持挂载以保留草稿与撤销栈 -->
          <div
            v-show="showingTool"
            ref="toolView"
            tabindex="-1"
            class="tools-tool-view"
            role="region"
            :aria-label="current?.tool.title"
          >
            <header v-if="current" class="tools-workspace-bar">
              <div class="tools-workspace-heading">
                <h2>{{ current.tool.title }}</h2>
                <span class="desktop-caption">{{ t('tools.desc.' + current.tool.id) }}</span>
              </div>
              <div class="tools-workspace-actions">
                <small v-if="loading || error || pending" role="status">{{
                  error || (loading || pending ? '正在加载…' : '')
                }}</small>
                <button
                  type="button"
                  class="tools-fav-btn tools-bar-fav"
                  :aria-pressed="isFavorite(current.tool.id)"
                  :aria-label="
                    (isFavorite(current.tool.id)
                      ? t('tools.removeFavorite')
                      : t('tools.addFavorite')) +
                    '：' +
                    current.tool.title
                  "
                  :title="
                    isFavorite(current.tool.id) ? t('tools.removeFavorite') : t('tools.addFavorite')
                  "
                  @click="toggleFav(current.tool.id)"
                >
                  <UiIcon :name="isFavorite(current.tool.id) ? 'star-filled' : 'star'" :size="16" />
                </button>
              </div>
            </header>
            <div class="tools-workspaces">
              <div
                v-for="s in sessions"
                v-show="active === s.tool.id"
                :key="s.tool.id"
                class="tools-workspace"
              >
                <component
                  :is="s.view"
                  :id="s.tool.id"
                  :draft="drafts[s.tool.id]"
                  :incoming="incomingTarget === s.tool.id ? incoming : undefined"
                  :action="s.action"
                  :shown="showingTool && !switching && active === s.tool.id"
                  :active="front && showingTool && !switching && active === s.tool.id"
                  @received="received"
                  @handoff="handoff"
                  @dirty="
                    (value: boolean) => (value ? dirty.add(s.tool.id) : dirty.delete(s.tool.id))
                  "
                />
              </div>
            </div>
          </div>

          <p v-if="error && (page !== 'tool' || isSearching)" class="tools-load-error" role="alert">
            {{ error }}
          </p>
          <div v-if="switching && heavy" class="tools-task-gate">
            <TaskSwitch :name="heavy.tool.title" @choose="choose" />
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
