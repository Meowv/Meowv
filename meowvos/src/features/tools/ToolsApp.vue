<script setup lang="ts">
import {
  computed,
  provide,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
  type Component,
  type Ref,
} from 'vue';
import type { Delivery } from './index';
import ToolPrompt from './components/ToolPrompt.vue';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { windowContextMenuPosition } from '@/shared/ui/contextMenu';
import { windowCommandButton, type WindowCommand } from '@/shared/windows/commands';
import { confirmationKey, activityKey } from './session/commands';
import { overlaysLocked, showToast } from '@/shared/composables/useToast';
import { actionId } from './session/actionIds';
import { entryKey, resolveEntry, sanitize } from './session/usage';

import { UiIcon } from '@/shared/icons';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { windowSidebarState, useCollapsibleSidebar } from '@/shared/ui/desktop-window/sidebar';
import { useWindowCommands } from '@/shared/windows/commands';
import type { Translate } from '@/i18n';
import { catalog, search, type Tool } from './catalog';
import { recordRecent, toggleFavorite, useToolUsage } from './session/usage';
import './styles/tools.css';

const props = defineProps<{
  t: Translate;
  inbox?: Ref<Delivery | undefined>;
  register: (guard?: () => boolean | Promise<boolean>) => void;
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
} = useCollapsibleSidebar({
  app: 'tools',
  root,
  narrowWidth: () =>
    page.value === 'tool' && active.value === 'image' && !windowSidebarState('tools').userChanged
      ? 1099
      : 799,
  menu: props.t,
});

const usage = useToolUsage();
const favorites = computed(() => new Set(usage.value.data.value.favorites));
const recentTools = computed(() =>
  usage.value.data.value.recent.map((r) => ({
    ...resolveEntry(entryKey(r.toolId, r.actionId))!,
    time: r.lastUsedAt,
  })),
);
const favoriteTools = computed(() =>
  usage.value.data.value.favorites.map((k) => ({ ...resolveEntry(k)!, time: 0 })),
);
const quick = computed(() => recentTools.value.filter((r) => r.action).slice(0, 6));
const dragged = ref('');
function move(key: string, to: number) {
  void usage.value.update((prev) => {
    const favorites = [...prev.favorites],
      from = favorites.indexOf(key);
    if (from < 0 || to < 0 || to >= favorites.length) return prev;
    favorites.splice(from, 1);
    favorites.splice(to, 0, key);
    return { ...prev, favorites };
  });
}
function removeRecent(key?: string) {
  const scope = usage.value;
  void scope
    .update((prev) => {
      const recent = key
        ? prev.recent.filter((row) => entryKey(row.toolId, row.actionId) !== key)
        : [];
      const original = prev.recent;
      showToast(key ? '已移除记录' : '已清空最近使用', {
        key: 'tools-recent',
        action: {
          label: '撤销',
          run() {
            if (usage.value !== scope) return;
            void scope
              .update((latest) => ({
                ...latest,
                recent:
                  latest.recent === recent
                    ? original
                    : sanitize({ ...latest, recent: [...latest.recent, ...original] }).recent,
              }))
              .catch(reportStorageError);
          },
        },
      });
      return { ...prev, recent };
    })
    .catch(reportStorageError);
}
function reportStorageError() {
  showToast('最近使用记录保存失败', { kind: 'error' });
}
function track(id: string, action = '') {
  action = actionId(id, action) ?? '';
  const last = usage.value.data.value.recent[0];
  if (last?.toolId === id && last.actionId === action && Date.now() - last.lastUsedAt < 15000)
    return;
  void usage.value.update((prev) => recordRecent(prev, id, action));
}
provide(activityKey, track);
const menu = shallowRef<{
  anchor?: HTMLElement;
  x?: number;
  y?: number;
  portal?: HTMLElement;
  layer?: number;
  items: [string, () => unknown][];
}>();
function recentMenu(e: MouseEvent, row: (typeof recentTools.value)[number]) {
  const pos = windowContextMenuPosition(e);
  menu.value = {
    x: e.clientX,
    y: e.clientY,
    portal: pos?.portal,
    layer: pos?.layer,
    items: [
      ['打开', () => open(row.tool, row.action)],
      [
        (isFavorite(row.key) ? '取消收藏' : '收藏') + row.tool.title + row.action,
        () => toggleFav(row.key),
      ],
      ['从最近使用中移除', () => removeRecent(row.key)],
      ['清空最近使用', () => removeRecent()],
    ],
  };
}
function selectMenu(id: string) {
  const item = menu.value?.items[Number(id)];
  menu.value = undefined;
  void item?.[1]();
}
function more() {
  const tool = current.value?.tool;
  if (!tool) return;
  if (menu.value) {
    menu.value = undefined;
    return;
  }
  const items: [string, () => unknown][] = tool.actions.map((a) => {
    const key = entryKey(tool.id, a);
    return [(isFavorite(key) ? '取消收藏 · ' : '收藏 · ') + a, () => toggleFav(key)];
  });
  items.push([
    '关于此工具',
    () =>
      ask(
        tool.title +
          ' · ' +
          props.t('tools.desc.' + tool.id) +
          '。正文仅在本机处理，不写入使用记录。' +
          (tool.id === 'simplified-traditional-converter' ? ' 使用 OpenCC 词级转换。' : ''),
        [],
      ),
  ]);
  const anchor = windowCommandButton(root.value, 'tools.more');
  const pos =
    anchor instanceof HTMLElement
      ? windowContextMenuPosition({ currentTarget: anchor, clientX: 0, clientY: 0 })
      : undefined;
  menu.value = { anchor, portal: pos?.portal, layer: pos?.layer, items };
}
const isSearching = computed(() => searchActive.value && query.value.trim().length > 0);
const results = computed(() => search(query.value));
const matchedIds = computed(() => new Set(results.value.map((row) => row.tool.id)));
const sidebarTools = computed(() =>
  catalog.filter((tool) => !isSearching.value || matchedIds.value.has(tool.id)),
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
const question = shallowRef<{ message: string; options: string[]; resolve: (i: number) => void }>();
function ask(message: string, options = ['继续']) {
  if (question.value || overlaysLocked.value) return Promise.resolve(-1);
  return new Promise<number>((resolve) => {
    question.value = { message, options, resolve };
  });
}
function answer(i: number) {
  const q = question.value;
  question.value = undefined;
  q?.resolve(i);
}
async function confirmTool(message: string) {
  return (await ask(message)) === 0;
}
provide(confirmationKey, confirmTool);
watch(
  overlaysLocked,
  (locked) => {
    if (!locked) return;
    answer(-1);
    if (switching.value) choose('cancel');
    menu.value = undefined;
  },
  { flush: 'sync' },
);
watch(front, (v) => {
  if (!v) menu.value = undefined;
});
watch(query, (value) => {
  searchActive.value = !!value.trim();
});

async function focusSearch() {
  if (!sidebarVisible.value) sidebarState.setSidebar(true);
  await nextTick();
  searchInput()?.focus({ preventScroll: true });
  searchInput()?.select();
}
function searchInput() {
  return root.value?.querySelector<HTMLInputElement>('.tools-search input[type="search"]');
}
function close() {
  if (switching.value) return false;
  const titles = catalog.filter((tool) => dirty.has(tool.id)).map((tool) => tool.title);
  return (
    !dirty.size ||
    ask('关闭将丢弃这些工具中未保存的内容，确定关闭？' + titles.join('、'), [
      '放弃修改并关闭',
    ]).then((i) => i === 0)
  );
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
  requestVersion++;
  answer(-1);
  clearTimeout(loadingHintTimer);
  props.register();
  window.removeEventListener('beforeunload', unload);
});

function isFavorite(id: string) {
  return favorites.value.has(id);
}
function toggleFav(id: string) {
  void usage.value.update((prev) => toggleFavorite(prev, id));
}
const loadingTool = ref('');
const retryOpen = shallowRef<() => void>();
// 模块加载很快时不必展示加载提示，避免切换工具时文字一闪而过。
const loadingHint = ref(false);
let loadingHintTimer: ReturnType<typeof setTimeout> | undefined;
watch(loading, (value) => {
  clearTimeout(loadingHintTimer);
  if (!value) {
    loadingHint.value = false;
    return;
  }
  loadingHintTimer = setTimeout(() => {
    loadingHint.value = true;
  }, 160);
});
let requestVersion = 0;
function go(next: Exclude<Page, 'tool'>) {
  searchActive.value = false;
  if (!incoming.value && !delivering.value && !pending.value) {
    requestVersion++;
    loading.value = false;
  }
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
  if (question.value) return;
  if (
    (e.metaKey || e.ctrlKey) &&
    !e.altKey &&
    e.key.toLowerCase() === 'k' &&
    !question.value &&
    !switching.value
  ) {
    e.preventDefault();
    e.stopPropagation();
    void focusSearch();
    return;
  }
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
  if (choice !== 'discard' && request.file) acknowledge();
  if (choice === 'discard') void open(request.tool, request.action, request.file, true);
  else if (choice === 'return' && heavy.value) {
    page.value = 'tool';
    active.value = heavy.value.tool.id;
    void nextTick(() => toolView.value?.focus({ preventScroll: true }));
  }
}
function received(success: boolean) {
  incoming.value = undefined;
  if (!pending.value) {
    if (success) {
      acknowledge();
    } else {
      failed.value = true;
      error.value = '文件接收失败';
    }
    return;
  }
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
const textTargets = new Set(['text-json-diff', 'simplified-traditional-converter']);
const failed = ref(false),
  delivering = ref(false);
function acknowledge() {
  failed.value = false;
  if (props.inbox) props.inbox.value = undefined;
}
function retry() {
  failed.value = false;
  error.value = '';
}
watch(
  () => [
    props.inbox?.value,
    overlaysLocked.value,
    loading.value,
    pending.value,
    switching.value,
    failed.value,
    delivering.value,
    incoming.value,
    question.value,
  ],
  async () => {
    const delivery = props.inbox?.value;
    if (
      overlaysLocked.value ||
      !delivery ||
      loading.value ||
      pending.value ||
      switching.value ||
      failed.value ||
      delivering.value ||
      incoming.value ||
      question.value
    )
      return;
    const tool = catalog.find((t) => t.id === delivery.target);
    if (!tool) return;
    delivering.value = true;
    try {
      if (textTargets.has(tool.id)) {
        if (delivery.file.size > 4 * 1024 ** 2) throw new Error('文本文件超过 4 MiB 上限');
        const text = await delivery.file.text();
        await open(tool);
        if (error.value || active.value !== tool.id) {
          failed.value = true;
          return;
        }
        const draft = drafts[tool.id];
        if (tool.id === 'text-json-diff') {
          draft.view = 'split';
          if (/\.jsonc?$/i.test(delivery.file.name)) draft.mode = 'json';
        }
        let key = 'text';
        if (tool.id === 'text-json-diff') {
          const side = await ask('将文件放在哪一侧？', ['作为左侧', '作为右侧']);
          if (side < 0) {
            acknowledge();
            return;
          }
          key = draft.mode === 'json' ? (side ? 'jsonRight' : 'jsonLeft') : side ? 'right' : 'text';
        }
        if (!draft[key] || (await confirmTool('当前草稿非空，替换为文件内容？'))) {
          draft[key] = text;
          await nextTick();
          track(tool.id);
        }
        acknowledge();
      } else {
        if (heavy.value?.tool === tool && !(await confirmTool('追加到现有工作区？'))) {
          acknowledge();
          return;
        }
        await open(tool, tool.id === 'qr-code' ? '二维码识别' : '', delivery.file);
        if (error.value) failed.value = true;
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : '读取投递文件失败';
      failed.value = true;
    } finally {
      delivering.value = false;
    }
  },
  { immediate: true },
);
async function handoff(file: File) {
  if (!(await confirmTool('将生成的 PDF 交给 PDF 工具后会释放图片工作区，继续吗？'))) return;
  if (loading.value || pending.value) return;
  const version = ++requestVersion;
  loading.value = true;
  error.value = '';
  const tool = catalog.find((item) => item.id === 'pdf')!;
  loadingTool.value = tool.title;
  try {
    const view = (await tool.load()).default;
    if (version !== requestVersion || overlaysLocked.value) return;
    drafts.pdf ??= {};
    incomingTarget.value = 'pdf';
    incoming.value = file;
    pending.value = { tool, view, action: '' };
  } catch {
    if (version === requestVersion) error.value = 'PDF 工具加载失败，已保留图片。';
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}
async function open(tool: Tool, action = '', file?: File, discard = false) {
  if (
    overlaysLocked.value ||
    (loading.value && delivering.value) ||
    pending.value ||
    switching.value ||
    incoming.value ||
    question.value
  )
    return;
  const version = ++requestVersion;
  retryOpen.value = undefined;
  loadingTool.value = tool.title;
  loading.value = false;
  const previous = heavy.value?.tool.id;
  if (!discard && tool.heavy && previous && previous !== tool.id && dirty.has(previous)) {
    switching.value = { tool, action, file };
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const view = (await tool.load()).default;
    if (version !== requestVersion) return;
    drafts[tool.id] ??= {};
    if (tool.heavy && previous && previous !== tool.id) dirty.delete(previous);
    if (file) {
      incomingTarget.value = tool.id;
      incoming.value = file;
    }
    const target = tool.heavy ? heavy : light;
    if (tool.heavy) light.value = undefined;
    target.value = { tool, view, action: actionId(tool.id, action) ?? '' };
    active.value = tool.id;
    page.value = 'tool';
    searchActive.value = false;
    if (action && !file && tool.id !== 'json') track(tool.id, action);
    if (drawerVisible.value) closeDrawer();
    await nextTick();
    if (version !== requestVersion) return;
    if (action && target.value?.action === actionId(tool.id, action))
      target.value = { tool, view, action: '' };
    toolView.value?.focus({ preventScroll: true });
  } catch {
    if (version !== requestVersion) return;
    if (file) failed.value = true;
    if (!file)
      retryOpen.value = () => {
        void open(tool, action);
      };
    error.value = tool.title + '加载失败。';
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}

const editor = shallowRef<HTMLTextAreaElement>();
const selection = ref(false);
function rememberEditor(event: Event) {
  if (event.target instanceof HTMLTextAreaElement) {
    editor.value = event.target;
    selection.value = event.target.selectionStart !== event.target.selectionEnd;
  } else if (event.type === 'focusin' && event.target instanceof HTMLInputElement)
    editor.value = undefined;
}
watch([active, page, isSearching], () => {
  editor.value = undefined;
  menu.value = undefined;
});
function editCommands(): WindowCommand[] {
  const el = editor.value;
  if (!showingTool.value || !el?.isConnected || el.disabled) return [];
  function invoke(command: string) {
    if (!el?.isConnected) return;
    el.focus();
    if (command === 'selectAll') el.select();
    else if (!document.execCommand(command)) {
      error.value = command === 'paste' ? '请在编辑区按 ⌘/Ctrl + V 粘贴' : '请使用系统剪贴板快捷键';
    }
  }
  return (
    [
      ['cut', '剪切', !el.readOnly && selection.value],
      ['copy', '复制', selection.value],
      ['paste', '粘贴', !el.readOnly],
      ['selectAll', '全选', !!el.value],
    ] as const
  ).map(([id, label, enabled]) => ({
    id: 'edit.tools-' + id,
    label,
    section: 'edit',
    enabled,
    invoke: () => invoke(id),
  }));
}
useWindowCommands(
  (): WindowCommand[] => {
    if (question.value || switching.value || !front.value) return [];
    const commands: WindowCommand[] = (['home', 'recent', 'favorites'] as const).map((id) => ({
      id: 'view.tools-' + id,
      section: 'view',
      label: props.t('tools.' + id),
      invoke: () => go(id),
    }));
    const tool = current.value?.tool;
    if (showingTool.value && tool)
      commands.push(
        {
          id: 'tools.star',
          section: 'app',
          placement: 'trailing',
          icon: isFavorite(tool.id) ? 'star-filled' : 'star',
          label: isFavorite(tool.id) ? '取消收藏' : '收藏工具',
          invoke: () => toggleFav(tool.id),
        },
        {
          id: 'tools.more',
          section: 'app',
          placement: 'trailing',
          icon: 'more',
          label: '更多操作',
          invoke: more,
        },
      );
    return [
      ...commands,
      ...editCommands(),
      {
        id: 'view.tools-search',
        section: 'view' as const,
        label: props.t('tools.search'),
        icon: 'search' as const,
        invoke: focusSearch,
      },
    ];
  },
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
    :aria-busy="loading"
    :data-sidebar="sidebarVisible"
    :data-narrow="sidebarState.narrow ? '' : undefined"
    @keydown="key"
    @focusin="rememberEditor"
    @select.capture="rememberEditor"
    @input="rememberEditor"
    @keyup="rememberEditor"
    @pointerup="rememberEditor"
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
            <UiIcon name="layout-grid" :size="17" />
            <span class="min-w-0 flex-1 truncate">{{ t('tools.home') }}</span>
          </DesktopSidebarItem>
          <DesktopSidebarItem
            class="tools-nav-item"
            :selected="page === 'recent' && !isSearching"
            @click="go('recent')"
          >
            <UiIcon name="history" :size="17" />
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

          <div class="tools-nav-sep" aria-hidden="true" />
          <DesktopSidebarItem
            v-for="tool in sidebarTools"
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
          <p v-if="isSearching && !sidebarTools.length" class="desktop-caption tools-nav-empty">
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
                <button
                  type="button"
                  class="tools-card-open"
                  :data-card-tool="row.tool.id"
                  @click="open(row.tool, row.action)"
                >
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
                  :aria-pressed="isFavorite(entryKey(row.tool.id, row.action))"
                  :aria-label="
                    (isFavorite(entryKey(row.tool.id, row.action))
                      ? t('tools.removeFavorite')
                      : t('tools.addFavorite')) +
                    '：' +
                    row.tool.title
                  "
                  :title="
                    isFavorite(entryKey(row.tool.id, row.action))
                      ? t('tools.removeFavorite')
                      : t('tools.addFavorite')
                  "
                  @click="toggleFav(entryKey(row.tool.id, row.action))"
                >
                  <UiIcon
                    :name="isFavorite(entryKey(row.tool.id, row.action)) ? 'star-filled' : 'star'"
                    :size="15"
                  />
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
            <h1 class="sr-only">{{ pageHeading }}</h1>

            <template v-if="page === 'home'">
              <div v-if="quick.length" class="tools-shortcuts">
                <button v-for="r in quick" :key="r.key" @click="open(r.tool, r.action)">
                  {{ r.action }}
                </button>
              </div>
              <div class="tools-grid">
                <div v-for="tool in catalog" :key="tool.id" class="tools-card">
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
            </template>

            <template v-else>
              <div
                v-if="page === 'recent' ? recentTools.length : favoriteTools.length"
                class="tools-list"
              >
                <div
                  v-for="(row, i) in page === 'recent' ? recentTools : favoriteTools"
                  :key="row.key"
                  class="tools-card"
                  :draggable="page === 'favorites'"
                  @dragstart="dragged = row.key"
                  @dragend="dragged = ''"
                  @dragover.prevent
                  @drop.prevent="move(dragged, i)"
                  @contextmenu.prevent="page === 'recent' && recentMenu($event, row)"
                >
                  <button
                    class="tools-card-open"
                    :data-card-tool="row.tool.id"
                    @click="open(row.tool, row.action)"
                  >
                    <span class="tools-card-icon"><UiIcon :name="row.tool.icon" :size="20" /></span>
                    <span class="tools-card-text"
                      ><strong>{{ row.tool.title }}</strong
                      ><small>{{ row.action || t('tools.desc.' + row.tool.id) }}</small></span
                    >
                    <time v-if="row.time">{{
                      new Date(row.time).toLocaleString('zh-CN', {
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    }}</time>
                  </button>
                  <button
                    v-if="page === 'favorites' && i"
                    class="move-fav"
                    :aria-label="'上移 ' + row.tool.title + row.action"
                    @click="move(row.key, i - 1)"
                  >
                    <UiIcon name="arrow-up" :size="16" />
                  </button>
                  <button
                    class="tools-fav-btn"
                    :aria-label="
                      (isFavorite(row.key) ? '取消收藏' : '收藏') + row.tool.title + row.action
                    "
                    :aria-pressed="isFavorite(row.key)"
                    @click="toggleFav(row.key)"
                  >
                    <UiIcon :name="isFavorite(row.key) ? 'star-filled' : 'star'" :size="16" />
                  </button>
                  <button
                    v-if="page === 'recent'"
                    class="tools-fav-btn"
                    :aria-label="'移除记录 ' + row.tool.title + row.action"
                    @click="removeRecent(row.key)"
                  >
                    <UiIcon name="close" :size="16" />
                  </button>
                </div>
                <button v-if="page === 'recent'" @click="removeRecent()">清空最近使用</button>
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
                  :shown="showingTool && !switching && !question && active === s.tool.id"
                  :active="front && showingTool && !switching && !question && active === s.tool.id"
                  @received="received"
                  @handoff="handoff"
                  @dirty="
                    (value: boolean) => (value ? dirty.add(s.tool.id) : dirty.delete(s.tool.id))
                  "
                />
              </div>
            </div>
          </div>

          <p v-if="loadingHint" role="status" class="tools-load-status">
            正在打开{{ loadingTool }}…
          </p>
          <p v-else-if="!loading && (error || failed)" class="tools-load-error" role="alert">
            {{ error }}<button v-if="retryOpen" @click="retryOpen">重试</button
            ><button v-if="!failed" aria-label="关闭提示" @click="error = ''">
              <UiIcon name="close" :size="16" />
            </button>
            <template v-if="failed"
              ><button @click="retry">重试</button> ·
              <button
                @click="
                  acknowledge();
                  error = '';
                "
              >
                取消投递
              </button></template
            >
          </p>
          <ToolPrompt
            v-if="switching && heavy"
            :message="
              heavy.tool.title +
              ' 还有未保存的内容，继续将放弃当前任务并打开 ' +
              switching.tool.title
            "
            :options="['返回原任务', '放弃并继续']"
            @choose="(value) => choose(value === 1 ? 'discard' : value === 0 ? 'return' : 'cancel')"
          />
        </div>
      </div>
    </div>
    <ToolPrompt
      v-if="question"
      :message="question.message"
      :options="question.options"
      @choose="answer"
    />
    <Teleport v-if="menu" :to="menu.portal ?? 'body'">
      <ContextMenu
        :placement="menu.anchor ? 'left-start' : 'auto'"
        :return-target="menu.anchor"
        :anchor="menu.anchor"
        :x="menu.x"
        :y="menu.y"
        :layer="menu.layer"
        :entries="menu.items.map(([label], i) => ({ id: String(i), label }))"
        @select="selectMenu"
        @close="menu = undefined"
      />
    </Teleport>
  </section>
</template>
