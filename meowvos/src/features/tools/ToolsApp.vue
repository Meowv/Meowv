<script setup lang="ts">
import { defaultT, type Translate } from '@/i18n';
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
import ToolEntryCollection from './components/ToolEntryCollection.vue';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { windowContextMenuPosition } from '@/shared/ui/contextMenu';
import type { WindowCommand } from '@/shared/windows/commands';
import { confirmationKey, activityKey, selectedActionKey } from './session/commands';
import {
  confirmToast,
  dismissToastKey,
  overlaysLocked,
  showToast,
} from '@/shared/composables/useToast';
import { actionId, actionLabel } from './session/actionIds';
import { entryKey, resolveEntry, sanitize } from './session/usage';

import { UiIcon } from '@/shared/icons';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { windowSidebarState, useCollapsibleSidebar } from '@/shared/ui/desktop-window/sidebar';
import { useWindowCommands } from '@/shared/windows/commands';
import { catalog, search, type Tool } from './catalog';
import { recordRecent, toggleFavorite, useToolUsage, useToolViewMode } from './session/usage';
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
  loading = ref(false);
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
const viewMode = useToolViewMode();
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
      showToast(key ? defaultT('tools.entryRemoved') : defaultT('tools.recentToolsCleared'), {
        key: 'tools-recent',
        action: {
          label: defaultT('common.undo'),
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
  showToast(defaultT('tools.couldntSaveRecentTools'), { kind: 'error' });
}
function track(id: string, action = '') {
  action = actionId(id, action) ?? '';
  const last = usage.value.data.value.recent[0];
  if (last?.toolId === id && last.actionId === action && Date.now() - last.lastUsedAt < 15000)
    return;
  void usage.value.update((prev) => recordRecent(prev, id, action));
}
provide(activityKey, track);
const selectedActions = ref<Record<string, string>>({});
provide(selectedActionKey, (id, action) => {
  const stable = actionId(id, action) ?? '';
  if (selectedActions.value[id] === stable) return;
  selectedActions.value = { ...selectedActions.value, [id]: stable };
});
const menu = shallowRef<{
  x?: number;
  y?: number;
  portal?: HTMLElement;
  layer?: number;
  items: [string, () => unknown][];
}>();
function recentMenu(e: MouseEvent, row: { key: string; tool: Tool; action: string }) {
  const pos = windowContextMenuPosition(e);
  menu.value = {
    x: e.clientX,
    y: e.clientY,
    portal: pos?.portal,
    layer: pos?.layer,
    items: [
      [defaultT('common.open'), () => open(row.tool, row.action)],
      [
        (isFavorite(row.key) ? defaultT('tools.removeFavorite') : defaultT('tools.favorite')) +
          row.tool.title +
          row.action,
        () => toggleFav(row.key),
      ],
      [defaultT('tools.removeFromRecentTools'), () => removeRecent(row.key)],
      [defaultT('tools.clearRecent'), () => removeRecent()],
    ],
  };
}
function selectMenu(id: string) {
  const item = menu.value?.items[Number(id)];
  menu.value = undefined;
  void item?.[1]();
}
const favoriteTarget = computed(() => {
  const tool = current.value?.tool;
  if (!tool) return undefined;
  const reported = selectedActions.value[tool.id];
  const actionKey =
    reported !== undefined
      ? reported
      : current.value.action || (tool.actions[0] ? actionId(tool.id, tool.actions[0]) : '');
  const actionName = actionKey ? actionLabel(tool.id, actionKey) : '';
  return actionName
    ? { key: entryKey(tool.id, actionKey), name: actionName }
    : { key: tool.id, name: '' };
});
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
const searchRows = computed(() =>
  results.value.map((r) => ({
    key: entryKey(r.tool.id, r.action),
    tool: r.tool,
    action: r.action,
    label: r.label,
    time: 0,
  })),
);
const menuRows = computed(() => {
  if (page.value === 'recent')
    return recentTools.value.map((r) => ({
      key: r.key,
      tool: r.tool,
      action: r.action,
      label: r.action || r.tool.title,
      time: r.time,
    }));
  if (page.value === 'favorites')
    return favoriteTools.value.map((r) => ({
      key: r.key,
      tool: r.tool,
      action: r.action,
      label: r.action || r.tool.title,
      time: 0,
    }));
  return catalog.map((tool) => ({
    key: tool.id,
    tool,
    action: '',
    label: tool.title,
    time: 0,
  }));
});

const pageHeading = computed(() =>
  page.value === 'recent'
    ? props.t('tools.recent')
    : page.value === 'favorites'
      ? props.t('tools.favorites')
      : props.t('tools.heading'),
);
const question = shallowRef<{ message: string; options: string[]; resolve: (i: number) => void }>();
function ask(message: string, options = [defaultT('tools.continue')]) {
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
function confirmTool(message: string) {
  return confirmToast({
    message,
    confirmLabel: defaultT('tools.continue'),
    key: 'tools-confirm-action',
    kind: 'warning',
  });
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
  if (!dirty.size) return true;
  const titles = catalog.filter((tool) => dirty.has(tool.id)).map((tool) => tool.title);
  return confirmToast({
    message: defaultT('tools.confirmDiscard', { titles: titles.join(' · ') }),
    confirmLabel: defaultT('tools.discardAndClose'),
    key: 'tools-confirm-discard',
    kind: 'warning',
  });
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
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
  requestVersion++;
  answer(-1);
  clearTimeout(loadingHintTimer);
  dismissToastKey(DELIVERY_ERROR_KEY);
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
const DELIVERY_ERROR_KEY = 'tools-delivery-error';
function received(success: boolean) {
  incoming.value = undefined;
  if (!pending.value) {
    // 各工具内部已用全局提示说明具体原因，这里直接结束本次投递避免重复报错或卡队列。
    acknowledge();
    return;
  }
  if (success) {
    dirty.delete('image');
    heavy.value = pending.value;
    active.value = 'pdf';
    page.value = 'tool';
    acknowledge();
  } else {
    dirty.delete('pdf');
    pending.value = undefined;
    reportDeliveryError(defaultT('tools.couldntReceivePdfImagesKept'));
    return;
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
function retryDelivery() {
  dismissToastKey(DELIVERY_ERROR_KEY);
  failed.value = false;
}
function reportDeliveryError(message: string) {
  failed.value = true;
  showToast(message, {
    kind: 'error',
    key: DELIVERY_ERROR_KEY,
    priority: true,
    action: { label: defaultT('common.retry'), run: retryDelivery },
    onDismiss: (reason) => {
      // 超时、手动关闭或被清空都视为放弃本次失败投递，避免后续投递一直卡在队列里。
      if (disposed || reason === 'action' || reason === 'replaced') return;
      acknowledge();
    },
  });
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
        if (delivery.file.size > 4 * 1024 ** 2)
          throw new Error(defaultT('tools.textFileExceeds4Mib'));
        const text = await delivery.file.text();
        if (!(await open(tool))) {
          reportDeliveryError(defaultT('tools.loadFailed', { name: tool.title }));
          return;
        }
        const draft = drafts[tool.id];
        if (tool.id === 'text-json-diff') {
          draft.view = 'split';
          if (/\.jsonc?$/i.test(delivery.file.name)) draft.mode = 'json';
        }
        let key = 'text';
        if (tool.id === 'text-json-diff') {
          const side = await ask(defaultT('tools.whichSideShouldReceiveTheFile'), [
            defaultT('tools.leftSide'),
            defaultT('tools.rightSide'),
          ]);
          if (side < 0) {
            acknowledge();
            return;
          }
          key = draft.mode === 'json' ? (side ? 'jsonRight' : 'jsonLeft') : side ? 'right' : 'text';
        }
        if (!draft[key] || (await confirmTool(defaultT('tools.replaceTheCurrentDraftWithThe')))) {
          draft[key] = text;
          await nextTick();
          track(tool.id);
        }
        acknowledge();
      } else {
        if (
          heavy.value?.tool === tool &&
          !(await confirmTool(defaultT('tools.appendToTheCurrentWorkspace')))
        ) {
          acknowledge();
          return;
        }
        if (!(await open(tool, tool.id === 'qr-code' ? 'scan' : '', delivery.file)))
          reportDeliveryError(defaultT('tools.loadFailed', { name: tool.title }));
      }
    } catch (e) {
      reportDeliveryError(
        e instanceof Error ? e.message : defaultT('tools.couldntReadTheIncomingFile'),
      );
    } finally {
      delivering.value = false;
    }
  },
  { immediate: true },
);
async function handoff(file: File) {
  if (!(await confirmTool(defaultT('tools.sendingTheGeneratedPdfToPdf')))) return;
  if (loading.value || pending.value) return;
  const version = ++requestVersion;
  loading.value = true;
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
    if (version === requestVersion)
      showToast(defaultT('tools.pdfToolsFailedToLoadImages'), {
        kind: 'error',
        key: 'tools-pdf-handoff-error',
      });
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}
async function open(tool: Tool, action = '', file?: File, discard = false): Promise<boolean> {
  if (
    overlaysLocked.value ||
    (loading.value && delivering.value) ||
    pending.value ||
    switching.value ||
    incoming.value ||
    question.value
  )
    return false;
  const version = ++requestVersion;
  loadingTool.value = tool.title;
  loading.value = false;
  const previous = heavy.value?.tool.id;
  if (!discard && tool.heavy && previous && previous !== tool.id && dirty.has(previous)) {
    switching.value = { tool, action, file };
    return false;
  }
  loading.value = true;
  try {
    const view = (await tool.load()).default;
    if (version !== requestVersion) return false;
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
    if (version !== requestVersion) return false;
    if (action && target.value?.action === actionId(tool.id, action))
      target.value = { tool, view, action: '' };
    toolView.value?.focus({ preventScroll: true });
    return true;
  } catch {
    if (version === requestVersion && !file)
      showToast(defaultT('tools.loadFailed', { name: tool.title }), {
        kind: 'error',
        key: 'tools-load-error:' + tool.id,
        action: {
          label: defaultT('common.retry'),
          run: () => {
            void open(tool, action);
          },
        },
      });
    return false;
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
      showToast(
        command === 'paste'
          ? defaultT('tools.pressCtrlVInTheEditor')
          : defaultT('tools.useTheSystemClipboardShortcuts'),
        {
          kind: 'warning',
          key: 'tools-edit-command',
        },
      );
    }
  }
  return (
    [
      ['cut', defaultT('tools.cut'), !el.readOnly && selection.value],
      ['copy', defaultT('common.copy'), selection.value],
      ['paste', defaultT('tools.paste'), !el.readOnly],
      ['selectAll', defaultT('tools.selectAll'), !!el.value],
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
    const target = favoriteTarget.value;
    if (showingTool.value && target) {
      const starred = isFavorite(target.key);
      commands.push({
        id: 'tools.star',
        section: 'app',
        placement: 'trailing',
        icon: starred ? 'star-filled' : 'star',
        label: target.name
          ? (starred ? defaultT('tools.unfavorite') : defaultT('tools.favoritePrefix')) +
            target.name
          : starred
            ? defaultT('tools.removeFavorite')
            : defaultT('tools.addFavorite'),
        invoke: () => toggleFav(target.key),
      });
    }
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
  () => `${page.value}:${active.value}:${isSearching.value}:${favoriteTarget.value?.key ?? ''}`,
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
              :aria-label="defaultT('tools.unsaved')"
              :title="defaultT('tools.unsavedChanges')"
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
            <ToolEntryCollection
              kind="search"
              :rows="searchRows"
              :layout="viewMode"
              :favorites="favorites"
              :heading="t('tools.search')"
              :t="t"
              @update:layout="viewMode = $event"
              @open="(tool, action) => open(tool, action)"
              @toggle-fav="toggleFav"
              @clear-query="query = ''"
            />
          </div>

          <!-- 全部工具 / 最近使用 / 我的收藏 -->
          <div
            v-show="!isSearching && page !== 'tool'"
            v-reveal-scrollbar
            class="tools-page desktop-app-scroll"
          >
            <ToolEntryCollection
              :kind="page === 'recent' ? 'recent' : page === 'favorites' ? 'favorites' : 'home'"
              :rows="menuRows"
              :layout="viewMode"
              :favorites="favorites"
              :dirty="dirty"
              :heading="pageHeading"
              :t="t"
              @update:layout="viewMode = $event"
              @open="(tool, action) => open(tool, action)"
              @toggle-fav="toggleFav"
              @remove-recent="removeRecent"
              @move="move"
              @row-context-menu="(row, event) => recentMenu(event, row)"
              @browse-all="go('home')"
            />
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

          <p v-if="loadingHint" role="status" class="tools-load-status context-menu-glass">
            {{ defaultT('tools.opening', { name: loadingTool }) }}
          </p>
          <ToolPrompt
            v-if="switching && heavy"
            :message="
              defaultT('tools.switchUnsaved', { from: heavy.tool.title, to: switching.tool.title })
            "
            :options="[defaultT('tools.returnToTask'), defaultT('tools.discardAndContinue')]"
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
        placement="auto"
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
