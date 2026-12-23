<script setup lang="ts">
import { useSidebarPresence } from '@/shared/ui/desktop-window/sidebarPresence';
import { defaultT } from '@/i18n';
import {
  computed,
  ref,
  shallowRef,
  watch,
  defineAsyncComponent,
  inject,
  nextTick,
  onBeforeUnmount,
  useId,
  type Ref,
} from 'vue';
import type { WindowFiles } from '@/contracts/files';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { UiIcon, AppIcon } from '@/shared/icons';
import { showToast } from '@/shared/composables/useToast';
import { documentSaveActions } from '@/shared/documents/fileActions';
import { useLocalPreference } from '@/shared/composables/useLocalPreference';
import { fileId } from '@/core/files/sessions';
import EditorMenu from '@/shared/documents/EditorMenu.vue';
import EditorSeparator from '@/shared/documents/EditorSeparator.vue';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import { isPopupEscape, restorePopupFocus } from '@/shared/windows/popupFocus';
import {
  useWindowCommands,
  windowCommandButton,
  type WindowCommand,
} from '@/shared/windows/commands';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import {
  windowContextMenuPosition,
  type MenuEntry,
  type WindowContextMenuPosition,
} from '@/shared/ui/contextMenu';
import DocumentPreview from './DocumentPreview.vue';
import { useFind } from './services/useFind';
import { useWorkspace } from './services/workspace';
import { useDocuments, report, type Tab } from './services/documents';
import { buildKnowledgeGraph, resolveWikiLink } from './services/knowledge';
import {
  extractRelativeImagePaths,
  formatMarkdownImageReference,
  resolveRelativeAssetPath,
  renderMarkdown,
} from './services/markdown';
import * as fs from './services/file-system';
import type { WorkspaceNode, WorkspaceDirectoryNode, WorkspaceFileNode } from './types/workspace';
import type { ExportExtension } from './services/export';
const GraphPanel = defineAsyncComponent(() => import('./GraphPanel.vue'));
const props = defineProps<{ files: WindowFiles; visible: boolean; isForeground?: () => boolean }>();
const storage = inject(BOOT_RESULT_KEY, undefined)?.scopeStorage.value;
const {
  load,
  stop: stopIndex,
  tree,
  history,
  remember,
  indexing,
  documents,
  query,
  results,
  tags,
  update,
} = useWorkspace(storage);
const recentWorkspaces = computed(() =>
  history.value.map((handle, index) => ({
    id: String(index),
    label: handle.name,
    icon: 'folder' as const,
  })),
);
function openRecentWorkspace(id: string) {
  const handle = history.value[Number(id)];
  if (handle) void folder(handle);
}
const { active, tabs, flushDrafts, create, close, save, reload, change, openFile, drafts, dirty } =
  useDocuments(props.files, storage, update);
const saveActions = computed(() => documentSaveActions(active.value?.session));
const documentStatus = computed(() => {
  const tab = active.value;
  if (!tab) return '';
  if (tab.saving) return defaultT('documents.saving');
  if (tab.dirty) {
    return defaultT(
      tab.draftState === 'saved'
        ? 'markdown.draftSaved'
        : tab.draftState === 'failed'
          ? 'markdown.draftNotSaved'
          : 'markdown.dirty',
    );
  }
  if (tab.fileState) {
    return defaultT(
      tab.fileState === 'created' ? 'documents.newFileSaved' : 'documents.fileSaved',
      {
        name: tab.name,
      },
    );
  }
  return defaultT(tab.session ? 'markdown.loaded' : 'common.untitled');
});
const root = ref<HTMLElement>(),
  main = ref<HTMLElement>(),
  sidebar = ref<HTMLElement>(),
  sidebarButton = ref<HTMLButtonElement>(),
  tabBar = ref<HTMLElement>(),
  attachment = ref<HTMLInputElement>();
const sidebarId = useId();
const editors = new Map<string, HTMLTextAreaElement>();
const modes = ['edit', 'split', 'preview'] as const;
const modeIcons = { edit: 'edit', split: 'layout', preview: 'show' } as const;
const blocks = [
  ['quote', '> ', ''],
  ['bullet', '- ', ''],
  ['number', '1. ', ''],
  ['inlineCode', '`', '`'],
  ['fence', '\n```\n', '\n```\n'],
  ['table', '\n| A | B |\n| --- | --- |\n| ', ' |  |\n'],
] as const;
const blockTools = [
  { id: 'quote', icon: 'quote' },
  { id: 'bullet', icon: 'list' },
  { id: 'number', icon: 'list-numbered' },
  { id: 'table', icon: 'table' },
  { id: 'fence', icon: 'code' },
] as const;
const blockEntries = computed<MenuEntry[]>(() => [
  { id: 'inlineCode', label: defaultT('markdown.inlineCode'), disabled: !canInsert.value },
  { id: 'remoteImage', label: defaultT('markdown.remoteImage'), disabled: !canInsert.value },
]);
function insertBlock(id: string) {
  const input = sourceFor();
  if (!input) return;
  if (id === 'undo' || id === 'redo') {
    input.focus();
    input.ownerDocument.execCommand?.(id);
    return;
  }
  if (id === 'remoteImage') {
    const value = prompt(defaultT('markdown.imageUrl'))?.trim();
    if (!value) return;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password) {
        insert('![](<' + url.href + '>)');
        return;
      }
    } catch {
      /* 统一提示 */
    }
    showToast(defaultT('markdown.invalidUrl'));
    return;
  }
  const item = blocks.find(([name]) => name === id);
  if (item) insert(item[1], item[2]);
}
const formatButtons = [
  { label: 'markdown.heading', icon: null, before: '## ', after: '' },
  { label: 'markdown.bold', icon: 'bold', before: '**', after: '**' },
  { label: 'markdown.italic', icon: 'italic', before: '*', after: '*' },
  { label: 'markdown.link', icon: 'link', before: '[', after: '](https://)' },
] as const;
const compact = ref(window.innerWidth < 700);
const narrow = ref(window.innerWidth < 670);
function observeWidth(
  element: Ref<HTMLElement | undefined>,
  breakpoint: number,
  small: Ref<boolean>,
) {
  watch(element, (el, _, cleanup) => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) small.value = entry.contentRect.width < breakpoint;
    });
    observer.observe(el);
    cleanup(() => observer.disconnect());
  });
}
observeWidth(root, 700, compact);
observeWidth(main, 670, narrow);

const mode = ref<(typeof modes)[number]>('split'),
  width = ref(48),
  panel = ref<keyof typeof panels>('files'),
  inlineSidebar = ref(true),
  narrowSidebar = ref(false),
  find = ref(''),
  finding = ref(false),
  tag = ref(''),
  category = ref('');
const side = computed({
  get: () => (compact.value ? narrowSidebar.value : inlineSidebar.value),
  set(open: boolean) {
    if (compact.value) narrowSidebar.value = open;
    else inlineSidebar.value = open;
  },
});
const drawer = computed(() => compact.value && narrowSidebar.value);
const sidebarMounted = useSidebarPresence(side, sidebar);
let drawerOrigin: HTMLElement | undefined;
watch(compact, (small) => {
  if (!small) {
    narrowSidebar.value = false;
    drawerOrigin = undefined;
  }
});
const view = computed(() => (narrow.value && mode.value === 'split' ? 'edit' : mode.value));
const background = ref(document.hidden);
const visible = computed(() => props.visible && !background.value);
function updateVisibility() {
  background.value = document.hidden;
}
document.addEventListener('visibilitychange', updateVisibility);
window.addEventListener('pagehide', flushDrafts);
const graphVisible = computed(() => panel.value === 'graph' && (side.value || compact.value));
const preview = ref<InstanceType<typeof DocumentPreview>>();
const previewTarget = ref(false);
const sourceVisible = computed(() => view.value !== 'preview' && !graphVisible.value);
const canInsert = computed(
  () => !active.value?.locked && sourceVisible.value && !drawer.value && !previewTarget.value,
);

function previewSelection() {
  const article = preview.value?.article;
  const selection = article?.ownerDocument.getSelection();
  if (
    article &&
    selection &&
    !selection.isCollapsed &&
    selection.rangeCount &&
    selection.getRangeAt(0).intersectsNode(article)
  )
    return selection;
}
function targetPreview() {
  previewTarget.value = true;
}
function targetSource(tab: Tab) {
  if (tab !== active.value) return;
  // 只有显式回到源码，才放弃预览选区；工具栏本身不改变操作目标。
  previewSelection()?.removeAllRanges();
  previewTarget.value = false;
}
watch(
  () => preview.value?.article,
  (article, _, cleanup) => {
    if (!article) return;
    const doc = article.ownerDocument;
    const selected = () => {
      if (visible.value && previewSelection()) targetPreview();
    };
    doc.addEventListener('selectionchange', selected);
    cleanup(() => doc.removeEventListener('selectionchange', selected));
  },
);
function chooseMode(next: (typeof modes)[number]) {
  if (mode.value === next && next !== 'edit') return;
  mode.value = next;
  if (next === 'preview') {
    finding.value = false;
    return;
  }
  const tab = active.value;
  void nextTick(() => {
    if (
      !tab ||
      tab !== active.value ||
      mode.value !== next ||
      !visible.value ||
      !sourceVisible.value
    )
      return;
    targetSource(tab);
    editors.get(tab.id)?.focus({ preventScroll: true });
  });
}

const types = {
  markdown: defaultT('markdown.document'),
  image: defaultT('documents.image'),
  audio: defaultT('markdown.audio'),
  video: defaultT('markdown.video'),
  text: defaultT('markdown.text'),
  pdf: 'PDF',
  book: defaultT('markdown.book'),
  draw: defaultT('whiteboard.title'),
  mind: defaultT('mind.title'),
  office: defaultT('markdown.office'),
  sqlite: defaultT('markdown.database'),
  other: defaultT('markdown.other'),
};
const fontSizes = [12, 14, 16, 18, 20, 24];
const autoWriteDelays = [1000, 3000, 10000];
const fontSize = useLocalPreference(
  'markdown-size',
  14,
  (v) => typeof v === 'number' && fontSizes.includes(v),
);
const wrap = useLocalPreference('markdown-wrap', true, (v) => typeof v === 'boolean');
const numbers = useLocalPreference('markdown-numbers', false, (v) => typeof v === 'boolean');
const sync = useLocalPreference('markdown-scroll', false, (v) => typeof v === 'boolean');
const scrollTop = ref(0);
const totalLines = computed(() =>
  numbers.value ? (active.value?.text.match(/\n/g)?.length ?? 0) + 1 : 0,
);
const lineHeight = computed(() => Math.round(fontSize.value * 1.8));
const firstLine = computed(() => Math.floor(scrollTop.value / lineHeight.value));
const gutter = computed(() =>
  Array.from(
    { length: Math.max(0, Math.min(150, totalLines.value - firstLine.value)) },
    (_, i) => firstLine.value + i + 1,
  ).join('\n'),
);
let follower: HTMLElement | undefined;
function scrollPane(event: Event) {
  const input = active.value && editors.get(active.value.id);
  const source = event.currentTarget as HTMLElement;
  if (source === input) scrollTop.value = Math.max(0, input.scrollTop);
  if (!sync.value || view.value !== 'split' || !input || !preview.value?.article) return;
  if (source === follower) {
    follower = undefined;
    return;
  }
  const target = source === input ? preview.value.article : input;
  const max = source.scrollHeight - source.clientHeight;
  if (max <= 0) return;
  const offset = (source.scrollTop / max) * (target.scrollHeight - target.clientHeight);
  if (Math.abs(target.scrollTop - offset) > 1) {
    follower = target;
    target.scrollTop = offset;
  }
}
watch(active, (tab) => {
  follower = undefined;
  scrollTop.value = tab ? (editors.get(tab.id)?.scrollTop ?? 0) : 0;
});
const panels = {
  files: 'files',
  search: 'search',
  tags: 'tags',
  assets: 'image',
  graph: 'git-branch',
} as const;
const formats: ExportExtension[] = ['md', 'html', 'pdf', 'png', 'docx'];
const exportEntries: MenuEntry[] = formats.map((format) => ({
  id: 'export:' + format,
  label: format.toUpperCase(),
}));
function selectExport(id: string) {
  const format = formats.find((value) => id === 'export:' + value);
  if (format) void exportDoc(format);
}
const expanded = ref(new Set<string>());
const menu = shallowRef<WindowContextMenuPosition & { node: WorkspaceNode }>();
const fileMenu = shallowRef<WindowContextMenuPosition & { tab?: Tab }>();
const ownsMenu = () => props.visible && (props.isForeground?.() ?? true);
watch(ownsMenu, (on) => {
  if (!on) {
    menu.value = undefined;
    fileMenu.value = undefined;
    narrowSidebar.value = false;
    drawerOrigin = undefined;
  }
});
function openWorkspaceMenu(node: WorkspaceNode, event: MouseEvent) {
  const position = windowContextMenuPosition(event);
  if (position && ownsMenu()) menu.value = { ...position, node };
}
const fileMenuEntries = computed<MenuEntry[]>(() => {
  const tab = active.value;
  return [
    ...(available
      ? [{ id: 'folder', label: defaultT('markdown.openFolder'), icon: 'folder' } as const]
      : []),
    ...(tab
      ? [
          { id: 'lock', label: defaultT('markdown.lock'), checkbox: true, checked: !!tab.locked },
          {
            id: 'auto',
            label: defaultT('documents.autoWrite'),
            disabled: !tab.session?.handle?.createWritable || tab.locked || tab.saving,
            children: [0, ...autoWriteDelays].map((ms) => ({
              id: 'auto:' + ms,
              label: ms ? defaultT('markdown.delay', { n: ms / 1000 }) : defaultT('common.close'),
              checked: (tab.autoDelay ?? 0) === ms,
            })),
          },
          ...saveActions.value.slice(1).map((action) => ({
            id: action.as ? 'save-as' : 'save',
            label: defaultT(action.label),
            icon: 'download' as const,
            disabled: tab.saving,
            divider: true,
          })),
          ...(tab.session?.handle
            ? [{ id: 'reload', label: defaultT('markdown.reload'), icon: 'refresh' } as const]
            : []),
          {
            id: 'editor-options',
            label: defaultT('markdown.options'),
            icon: 'settings' as const,
            children: [
              {
                id: 'wrap',
                label: defaultT('markdown.wrap'),
                checked: wrap.value && !numbers.value,
                checkbox: true,
              },
              {
                id: 'numbers',
                label: defaultT('markdown.numbers'),
                checked: numbers.value,
                checkbox: true,
              },
              { id: 'sync', label: defaultT('markdown.sync'), checked: sync.value, checkbox: true },
              ...fontSizes.map((size) => ({
                id: 'size:' + size,
                label: defaultT('markdown.fontSize', { size }),
                checked: fontSize.value === size,
                divider: size === 12,
              })),
            ],
          },
          { id: 'find', label: defaultT('markdown.find'), icon: 'search' as const },
          {
            id: 'export',
            label: defaultT('documents.export'),
            icon: 'share' as const,
            divider: true,
            children: exportEntries,
          },
        ]
      : []),
  ];
});
function openFileMenu(event: MouseEvent) {
  if (fileMenu.value) {
    fileMenu.value = undefined;
    return;
  }
  const position = windowContextMenuPosition(event);
  if (position && ownsMenu()) fileMenu.value = { ...position, tab: active.value };
}
function toggleWrap() {
  wrap.value = numbers.value || !wrap.value;
  numbers.value = false;
}
function toggleLock(tab: Tab) {
  tab.locked = !tab.locked;
  tab.autoDelay = undefined;
}
function chooseFileAction(id: string) {
  const context = fileMenu.value;
  fileMenu.value = undefined;
  if (!context || !ownsMenu()) return;
  if (id === 'folder') void folder();
  else if (context.tab && context.tab === active.value) {
    const tab = context.tab;
    if (id === 'numbers') numbers.value = !numbers.value;
    else if (id === 'sync') sync.value = !sync.value;
    else if (id === 'wrap') toggleWrap();
    else if (id.startsWith('size:')) fontSize.value = Number(id.slice(5));
    else if (id === 'lock') toggleLock(tab);
    else if (id.startsWith('auto:') && !tab.locked) tab.autoDelay = Number(id.slice(5));
    else if (id === 'save' || id === 'save-as') void save(tab, id === 'save-as');
    else if (id === 'reload') void reload(tab);
    else if (id === 'find') showFind();
    else selectExport(id);
  }
}
const available = fs.isFileSystemAccessSupported();
const cursor = ref('1 : 1');

function forgetDraft(id: string) {
  if (!confirm(defaultT('markdown.forgetPrompt'))) return;
  void storage
    ?.remove('markdown-draft:' + id)
    .then(() => {
      drafts.value = drafts.value.filter((d) => d.id !== id);
    })
    .catch(() => showToast(defaultT('markdown.forgetError')));
}
const graph = computed(() =>
  buildKnowledgeGraph(documents.value.slice(0, 400), { includeTags: true }),
);
let alive = true;
const lifetime = new AbortController();
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', updateVisibility);
  window.removeEventListener('pagehide', flushDrafts);
  alive = false;
  lifetime.abort();
});
let splitChanged = false;
let splitTimer: ReturnType<typeof setTimeout> | undefined;
function persistSplit() {
  clearTimeout(splitTimer);
  splitTimer = undefined;
  if (splitChanged) void storage?.setJson('markdown-split', width.value).catch(() => {});
}
const splitWidth = computed({
  get: () => width.value,
  set(value: number) {
    width.value = value;
    splitChanged = true;
    clearTimeout(splitTimer);
    splitTimer = setTimeout(persistSplit, 220);
  },
});
onBeforeUnmount(() => {
  if (splitTimer) persistSplit();
});
void storage
  ?.getJson<number>('markdown-split')
  .catch(() => null)
  .then((n) => {
    if (alive && !splitChanged && n && n >= 25 && n <= 75) width.value = n;
  });
const nodes = computed(() => {
  const list: { node: WorkspaceNode; depth: number }[] = [];
  function visit(dir: WorkspaceDirectoryNode, depth: number) {
    for (const node of dir.children) {
      if (node.kind === 'file' && category.value && node.category !== category.value) continue;
      list.push({ node, depth });
      if (node.kind === 'directory' && expanded.value.has(node.path)) visit(node, depth + 1);
    }
  }
  if (tree.value) visit(tree.value.root, 0);
  return list;
});
function focusDocument() {
  if (!visible.value || !ownsMenu() || drawer.value || !active.value) return;
  if (view.value === 'preview') restorePopupFocus(preview.value?.article);
  else restorePopupFocus(editors.get(active.value.id));
}
function rememberDrawerOrigin() {
  if (!compact.value || drawer.value) return;
  const current = root.value?.ownerDocument.activeElement;
  if (current instanceof HTMLElement && main.value?.contains(current)) drawerOrigin = current;
}
function closeDrawer(returnToDocument = false) {
  const origin = drawerOrigin;
  drawerOrigin = undefined;
  narrowSidebar.value = false;
  void nextTick(() => {
    if (!visible.value || !ownsMenu() || drawer.value) return;
    if (returnToDocument) focusDocument();
    else
      restorePopupFocus(
        origin?.getClientRects().length
          ? origin
          : (windowCommandButton(root.value, 'view.toggle-sidebar') ?? sidebarButton.value),
      );
  });
}
function toggleSidebar() {
  if (drawer.value) closeDrawer();
  else side.value = !side.value;
}
function newDocument() {
  create();
  if (drawer.value) closeDrawer(true);
}
function pickDocument() {
  if (drawer.value) closeDrawer();
  void props.files.pick();
}
function focusSidebar() {
  const target =
    (panel.value === 'search'
      ? sidebar.value?.querySelector<HTMLElement>('input[type="search"]')
      : undefined) ?? root.value?.querySelector<HTMLElement>('.activity-bar [aria-pressed="true"]');
  restorePopupFocus(target);
}
watch(
  drawer,
  (open) => {
    if (open) focusSidebar();
  },
  { flush: 'post' },
);
function choosePanel(name: keyof typeof panels) {
  panel.value = name;
  if (name === 'graph' && compact.value) {
    closeDrawer();
    return;
  }
  if (!side.value) rememberDrawerOrigin();
  side.value = true;
  if (name === 'search') void nextTick(focusSidebar);
}
function activatePanel(name: keyof typeof panels) {
  if (name === panel.value && compact.value && graphVisible.value) panel.value = 'files';
  else if (name === panel.value && side.value) toggleSidebar();
  else choosePanel(name);
}
function track(t: Tab) {
  const input = editors.get(t.id);
  if (!input || active.value !== t) return;
  const lines = input.value.slice(0, input.selectionStart).split('\n');
  cursor.value = lines.length + ' : ' + (lines.at(-1)!.length + 1);
}
watch(visible, (shown) => {
  if (!shown) {
    flushDrafts();
    menu.value = undefined;
    fileMenu.value = undefined;
    narrowSidebar.value = false;
  }
});
watch(active, async (t) => {
  flushDrafts();
  fileMenu.value = undefined;
  finding.value = false;
  previewTarget.value = false;
  await nextTick();
  if (!t || !visible.value) return;
  track(t);
  focusDocument();
  tabBar.value
    ?.querySelector('[aria-current=true]')
    ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
});
async function folder(handle?: FileSystemDirectoryHandle) {
  if (modifying.value || tabs.some((t) => t.saving)) return;
  if (dirty.value && !confirm(defaultT('markdown.switchPrompt'))) return;
  try {
    menu.value = undefined;
    if (await load(handle)) {
      for (const tab of tabs) tab.path = undefined;
      expanded.value.clear();
      choosePanel('files');
      active.value = undefined;
    }
  } catch (e) {
    report(e);
  }
}
function locate(path: string) {
  const node = tree.value?.files.find((n) => n.path === path);
  if (node) void open(node);
  else showToast(defaultT('markdown.missing'));
}
async function open(node: WorkspaceNode) {
  if (node.kind === 'directory') {
    if (!expanded.value.delete(node.path)) expanded.value.add(node.path);
    return;
  }
  if (modifying.value) return;
  const workspace = tree.value;
  const inDrawer = drawer.value;
  try {
    if (node.category !== 'markdown') {
      await props.files.openWith(
        node.handle
          .getFile()
          .then((file) =>
            alive && workspace === tree.value
              ? { file, handle: node.handle, source: 'app' as const }
              : undefined,
          ),
        'prefer',
      );
      return;
    }
    const file = await node.handle.getFile();
    if (!alive || workspace !== tree.value) return;
    await openFile(file, node.handle, node.path);
    if (inDrawer && drawer.value && active.value?.path === node.path) closeDrawer(true);
  } catch (e) {
    report(e);
  }
}
function link(target: string) {
  const path = resolveRelativeAssetPath(active.value?.path ?? '', target);
  const wiki = resolveWikiLink(
    target,
    documents.value,
    documents.value.find((d) => d.path === active.value?.path),
  );
  locate(wiki?.path ?? path ?? '');
}
const actions = computed(() => [
  ...(menu.value?.node.kind === 'directory'
    ? [
        { id: 'new', label: defaultT('markdown.create') },
        { id: 'folder', label: defaultT('markdown.createFolder') },
      ]
    : []),
  { id: 'rename', label: defaultT('documents.rename') },
  { id: 'move', label: defaultT('markdown.move') },
  { id: 'delete', label: defaultT('documents.delete'), danger: true },
]);
const modifying = ref(false);
async function modify(id: string, node = menu.value?.node) {
  menu.value = undefined;
  const root = tree.value?.root;
  if (!root || !node || modifying.value) return;
  modifying.value = true;
  const related = tabs.filter(
    (t) => t.path && (t.path === node.path || t.path.startsWith(node.path + '/')),
  );
  try {
    const parentPath = node.path.split('/').slice(0, -1).join('/');
    const parent = await fs.getDirectoryHandleByRelativePath(root.handle, parentPath);
    if (!parent || !alive || root !== tree.value?.root) return;
    if (id === 'new' || id === 'folder') {
      if (node.kind !== 'directory') return;
      const name = prompt(
        id === 'new' ? defaultT('documents.name') : defaultT('markdown.folderName'),
      );
      if (!name) return;
      if (id === 'new') await fs.createMarkdownFile(node.handle, name);
      else await fs.createDirectory(node.handle, name);
      expanded.value.add(node.path);
    } else {
      if (related.length) {
        showToast(defaultT('markdown.closeBeforeEdit'));
        return;
      }
      if (id === 'delete') {
        if (!confirm(defaultT('markdown.confirmDelete', { name: node.name }))) return;
        await fs.deleteEntry(parent, node.name, { recursive: false });
      } else if (id === 'rename') {
        const name = prompt(defaultT('markdown.newName'), node.name);
        if (!name || name === node.name) return;
        await fs.renameEntry(parent, node.name, name, lifetime.signal);
      } else if (id === 'move') {
        const to = prompt(defaultT('markdown.destination'));
        if (to === null) return;
        const dest = await fs.getDirectoryHandleByRelativePath(root.handle, to);
        if (!alive || root !== tree.value?.root) return;
        if (!dest) {
          showToast(defaultT('markdown.missingFolder'));
          return;
        }
        await fs.moveEntry(parent, node.name, dest, lifetime.signal);
        expanded.value.add(to);
      }
    }
    if (alive && root === tree.value?.root) await load(root.handle);
  } catch (e) {
    if (alive) report(e);
  } finally {
    modifying.value = false;
  }
}
function sourceFor(tab = active.value) {
  if (
    !tab ||
    tab !== active.value ||
    !visible.value ||
    !canInsert.value ||
    props.isForeground?.() === false ||
    previewSelection()
  )
    return;
  return editors.get(tab.id);
}
function insert(start: string, end = '') {
  const tab = active.value;
  const input = sourceFor(tab);
  if (!tab || !input) return;
  const a = input.selectionStart,
    b = input.selectionEnd,
    direction = input.selectionDirection;
  // textarea 将 CRLF 归一为 LF，选区下标必须对应 textarea 自己的内容。
  const text = start + input.value.slice(a, b) + end;
  input.focus({ preventScroll: true });
  if (!input.ownerDocument.execCommand?.('insertText', false, text)) {
    input.setRangeText(text, a, b, 'end');
    change(tab, input.value);
  }
  input.setSelectionRange(a + start.length, b + start.length, direction);
  track(tab);
}
const assetSearch = ref('');
const assetsShown = ref(40);
watch(assetSearch, () => (assetsShown.value = 40));
const filteredAssets = computed(
  () =>
    tree.value?.assets.filter((a) =>
      a.path.toLowerCase().includes(assetSearch.value.trim().toLowerCase()),
    ) ?? [],
);
const thumbnails = shallowRef(new Map<string, string>());
watch(
  () => (panel.value === 'assets' ? filteredAssets.value.slice(0, assetsShown.value) : []),
  async (items, _, cleanup) => {
    const urls = new Map<string, string>();
    let stale = false;
    cleanup(() => {
      stale = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    });
    thumbnails.value = urls;
    for (const item of items) {
      if (stale) return;
      try {
        const file = await item.handle.getFile();
        if (
          !stale &&
          file.size <= 12 * 1024 ** 2 &&
          /^image\/(png|jpeg|gif|webp)$/.test(file.type)
        ) {
          urls.set(item.path, URL.createObjectURL(file));
          thumbnails.value = new Map(urls);
        }
      } catch {
        /* 失去授权时仍可查看路径。 */
      }
    }
  },
);
async function copyReference(asset: WorkspaceFileNode) {
  const text = assetReference(asset);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast(defaultT('markdown.copied'));
  } catch {
    showToast(defaultT('markdown.copyFailed'));
  }
}
function assetReference(asset: WorkspaceFileNode) {
  const path = active.value?.path;
  if (!path) return;
  const parts = path.split('/').slice(0, -1),
    dest = asset.path.split('/');
  while (parts.length && parts[0] === dest[0]) {
    parts.shift();
    dest.shift();
  }
  return formatMarkdownImageReference(asset.name, '../'.repeat(parts.length) + dest.join('/'));
}
function insertAsset(asset: WorkspaceFileNode) {
  const text = assetReference(asset);
  if (text) insert(text);
}
function receiveImage(event: ClipboardEvent | DragEvent) {
  const files = 'clipboardData' in event ? event.clipboardData?.files : event.dataTransfer?.files;
  if (
    files?.length !== 1 ||
    !files[0].type.startsWith('image/') ||
    !active.value?.path ||
    active.value.locked
  )
    return;
  event.stopPropagation();
  event.preventDefault();
  targetSource(active.value);
  void attach(files[0]);
}
async function attach(file = attachment.value?.files?.[0]) {
  const input = attachment.value,
    tab = active.value,
    root = tree.value?.root;
  if (input) input.value = '';
  if (!file || !tab?.path || !root || modifying.value || !sourceFor(tab)) return;
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 12 * 1024 ** 2) {
    showToast(defaultT('markdown.imageLimit'));
    return;
  }
  try {
    const parent = await fs.getDirectoryHandleByRelativePath(
      root.handle,
      tab.path.split('/').slice(0, -1).join('/'),
    );
    if (!parent || !alive || !sourceFor(tab) || root !== tree.value?.root) return;
    await fs.ensurePermission(parent, 'readwrite');
    if (!alive || !sourceFor(tab) || root !== tree.value?.root) return;
    const folder = await parent.getDirectoryHandle('assets', { create: true });
    if (!alive || !sourceFor(tab) || root !== tree.value?.root) return;
    const filename = fileId() + '.' + file.type.slice(6);
    await fs.createFile(folder, filename, file);
    if (!alive || root !== tree.value?.root) return;
    if (sourceFor(tab)) insert(formatMarkdownImageReference(file.name, 'assets/' + filename));
    else showToast(defaultT('markdown.assetStored'));

    await load(root.handle);
  } catch (e) {
    report(e);
  }
}
const { match, findOnEnter, findNext, findMirror } = useFind(
  active,
  editors,
  find,
  finding,
  visible,
  sourceVisible,
  track,
);
function closeFind() {
  finding.value = false;
  if (active.value && sourceVisible.value)
    editors.get(active.value.id)?.focus({ preventScroll: true });
}
const findBox = ref<HTMLInputElement>();
function showFind() {
  if (!active.value) return;
  if (drawer.value) {
    narrowSidebar.value = false;
    drawerOrigin = undefined;
  }
  if (panel.value === 'graph') panel.value = 'files';
  finding.value = true;
  if (mode.value === 'preview') mode.value = 'edit';
  void nextTick(() => findBox.value?.focus());
}
function escapeLayer(event: KeyboardEvent) {
  if (!visible.value || !ownsMenu() || !isPopupEscape(event)) return false;
  if (drawer.value) closeDrawer();
  else if (finding.value) closeFind();
  else return false;
  event.preventDefault();
  event.stopPropagation();
  return true;
}
watch(root, (element, _, cleanup) => {
  // 标题操作是内容节点的同窗兄弟；Esc 仍先由当前 Markdown 处理。
  const frame = element?.closest<HTMLElement>('[data-window-frame]');
  if (!frame) return;
  frame.addEventListener('keydown', escapeLayer);
  cleanup(() => frame.removeEventListener('keydown', escapeLayer));
});
function keys(e: KeyboardEvent) {
  if (!visible.value || !ownsMenu() || e.defaultPrevented || e.isComposing || e.keyCode === 229)
    return;
  if (escapeLayer(e)) return;
  if (!e.metaKey && !e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (!e.altKey && !e.shiftKey && sourceFor() === e.target && ['b', 'i', 'k', 'e'].includes(k)) {
    e.preventDefault();
    if (k === 'e') insertBlock('inlineCode');
    else {
      const action = formatButtons[k === 'b' ? 1 : k === 'i' ? 2 : 3];
      insert(action.before, action.after);
    }
    return;
  }
  if (k === 's' && active.value) {
    e.preventDefault();
    void save(active.value, e.shiftKey);
  }
  if (k === 'f') {
    e.preventDefault();
    if (e.shiftKey) choosePanel('search');
    else showFind();
  }
}
async function exportDoc(format: ExportExtension) {
  const tab = active.value;
  if (!tab) return;
  const { path, name, text } = tab,
    workspace = tree.value,
    assets = workspace?.assets;
  const urls = new Map<string, Blob>();
  const byPath = new Map<string, string>();
  try {
    const x = await import('./services/export');
    if (path && assets && format !== 'md') {
      let size = 0;
      for (const src of extractRelativeImagePaths(text).slice(0, 60)) {
        const f = assets.find((a) => a.path === resolveRelativeAssetPath(path, src));
        if (!f) continue;
        const blob = await f.handle.getFile();
        if (!alive || !tabs.includes(tab) || workspace !== tree.value) return;
        if (
          /^image\/(png|jpeg|gif|webp)$/.test(blob.type) &&
          (size += blob.size) <= 24 * 1024 ** 2
        ) {
          const url = URL.createObjectURL(blob);
          urls.set(url, blob);
          byPath.set(f.path, url);
        }
      }
    }
    const options = {
      filename: name.replace(/\.[^.]+$/, ''),
      title: name,
      resolveImageBlob: async (src: string) => urls.get(src),
    };
    const html = renderMarkdown(text, {
      path,
      imageResolver: ({ resolvedPath }) => byPath.get(resolvedPath ?? ''),
    });
    const artifact =
      format === 'md'
        ? x.createMarkdownExport(text, options)
        : await {
            html: x.createHtmlExport,
            png: x.createImageExport,
            pdf: x.createPdfExport,
            docx: x.createDocxExport,
          }[format](html, options);
    if (!alive || !tabs.includes(tab) || workspace !== tree.value) return;
    x.downloadExport(artifact);
    showToast(
      artifact.warnings.length
        ? defaultT('markdown.partialDownload')
        : defaultT('documents.copyDownloadStarted'),
    );
  } catch {
    if (alive) showToast(defaultT('markdown.exportError'), { kind: 'warning' });
  } finally {
    for (const url of urls.keys()) URL.revokeObjectURL(url);
  }
}
const inWindow = useWindowCommands(
  (): WindowCommand[] => {
    const tab = active.value;
    return [
      {
        id: 'file.new',
        section: 'file',
        label: defaultT('markdown.create'),
        icon: 'add',
        invoke: newDocument,
      },
      {
        id: 'file.open',
        section: 'file',
        label: defaultT('markdown.open'),
        icon: 'folder',
        invoke: pickDocument,
      },
      ...(tab
        ? saveActions.value.map((action): WindowCommand => ({
            id: 'file.' + action.label,
            section: 'file',
            label: defaultT(action.label),
            enabled: !tab.saving,
            icon: action.label === 'documents.save' ? 'confirm' : 'download',
            invoke: () => save(tab, action.as),
          }))
        : []),
      {
        id: 'view.toggle-sidebar',
        section: 'view',
        label: defaultT(side.value ? 'markdown.hideFileArea' : 'markdown.showFileArea'),
        icon: 'layout-sidebar',
        checked: side.value,
        expanded: side.value,
        controls: side.value ? sidebarId : undefined,
        placement: 'leading',
        invoke: toggleSidebar,
      },
      ...modes.map((item): WindowCommand => ({
        id: 'view.mode-' + item,
        section: 'view',
        label: defaultT('markdown.mode.' + item),
        icon: modeIcons[item],
        enabled: !!tab && (item !== 'split' || !narrow.value),
        checked: !!tab && view.value === item,
        invoke: () => chooseMode(item),
      })),
      {
        id: 'edit.find',
        section: 'edit',
        label: defaultT('markdown.find'),
        icon: 'search',
        enabled: !!tab,
        invoke: showFind,
      },
    ];
  },
  () => {
    const tab = active.value;
    return tab && JSON.stringify([tab.id, tab.revision, tab.session?.id, tab.name]);
  },
  () => active.value?.name,
);
</script>
<template>
  <section
    ref="root"
    class="work"
    @keydown="keys"
    @dragover="files.drop"
    @drop="files.drop"
    @wheel.stop
  >
    <div class="layout">
      <nav class="activity-bar" :aria-label="defaultT('markdown.navigation')">
        <button
          v-for="(icon, name) in panels"
          :key="name"
          type="button"
          :title="defaultT('markdown.panel.' + name)"
          :aria-label="defaultT('markdown.panel.' + name)"
          :aria-pressed="panel === name && (side || graphVisible)"
          :aria-controls="side ? sidebarId : undefined"
          @pointerdown="rememberDrawerOrigin"
          @click="activatePanel(name)"
        >
          <UiIcon :name="icon" :size="19" />
        </button>
      </nav>
      <Transition name="sidebar-scrim">
        <button
          v-if="drawer"
          class="dismiss desktop-sidebar-backdrop"
          :aria-label="defaultT('common.hideSidebar')"
          tabindex="-1"
          @click="closeDrawer()"
        />
      </Transition>
      <aside
        v-if="sidebarMounted"
        :data-sidebar-motion="compact ? 'drawer' : 'inline'"
        :inert="!side || undefined"
        :id="sidebarId"
        ref="sidebar"
        :class="{ 'drawer-panel': compact }"
        :aria-label="defaultT('markdown.navigation')"
      >
        <header class="sidebar-heading">
          <strong>{{
            defaultT(panel === 'files' ? 'markdown.explorer' : 'markdown.panel.' + panel)
          }}</strong>
          <div v-if="panel === 'files' && tree" class="workspace-actions">
            <button
              class="icon-button"
              :aria-label="defaultT('markdown.create')"
              :title="defaultT('markdown.create')"
              :disabled="modifying"
              @click="modify('new', tree.root)"
            >
              <UiIcon name="add" :size="18" />
            </button>
            <button
              class="icon-button"
              :aria-label="defaultT('markdown.createFolder')"
              :title="defaultT('markdown.createFolder')"
              :disabled="modifying"
              @click="modify('folder', tree.root)"
            >
              <UiIcon name="folder-add" :size="18" />
            </button>
            <button
              class="icon-button"
              :aria-label="defaultT('documents.refresh')"
              :title="defaultT('documents.refresh')"
              :disabled="modifying || indexing"
              @click="load(tree.root.handle).catch(report)"
            >
              <UiIcon name="refresh" :size="18" />
            </button>
          </div>
        </header>
        <div class="scroll desktop-app-scroll">
          <template v-if="panel === 'files'">
            <template v-if="tree">
              <select v-model="category" :aria-label="defaultT('markdown.fileType')">
                <option value="">{{ defaultT('markdown.allTypes') }}</option>
                <option
                  v-for="c in [...new Set(tree.files.map((f) => f.category))]"
                  :key="c"
                  :value="c"
                >
                  {{ types[c] }}
                </option>
              </select>
              <DesktopSidebarItem
                class="row"
                v-for="{ node, depth } in nodes"
                :key="node.path"
                :title="node.path"
                :style="{
                  paddingInlineStart:
                    Math.min(depth, 6) * 12 + (node.kind === 'directory' ? 8 : 30) + 'px',
                }"
                :selected="active?.path === node.path"
                :aria-expanded="node.kind === 'directory' ? expanded.has(node.path) : undefined"
                @click="open(node)"
                @contextmenu.prevent.stop="openWorkspaceMenu(node, $event)"
              >
                <UiIcon
                  :name="
                    node.kind === 'directory'
                      ? expanded.has(node.path)
                        ? 'chevron-down'
                        : 'chevron-right'
                      : 'file-text'
                  "
                  :size="15"
                />
                <UiIcon v-if="node.kind === 'directory'" name="folder" :size="16" />
                <span class="truncate">{{ node.name }}</span>
              </DesktopSidebarItem>
            </template>
            <button v-else-if="available" @click="folder()">
              {{ defaultT('markdown.pickFolder') }}
            </button>
          </template>
          <template v-if="panel === 'search'">
            <DesktopSearch
              v-model="query"
              :label="defaultT('markdown.search')"
              :clear-label="defaultT('common.clearSearch')"
            />
            <button class="result" v-for="r in results" :key="r.path" @click="locate(r.path)">
              <b>{{ r.title }}</b><small>{{ r.snippet }}</small>
            </button></template
          >
          <template v-if="panel === 'tags'"
            ><button
              v-for="t in tags"
              :key="t"
              :aria-pressed="tag === t"
              @click="tag = tag === t ? '' : t"
            >
              #{{ t }}
            </button>
            <button
              v-for="d in documents.filter((d) => d.tags.includes(tag))"
              :key="d.path"
              class="row"
              @click="locate(d.path)"
            >
              {{ d.title }}
            </button></template
          >
          <template v-if="panel === 'assets' && tree">
            <input
              v-model="assetSearch"
              type="search"
              :placeholder="defaultT('markdown.searchAssets')"
              :aria-label="defaultT('markdown.searchAssets')"
            />
            <div
              class="asset-row"
              v-for="asset in filteredAssets.slice(0, assetsShown)"
              :key="asset.path"
            >
              <button
                :disabled="!active?.path || !canInsert"
                class="row"
                :title="defaultT(canInsert ? 'markdown.insertImage' : 'markdown.targetSource')"
                @click="insertAsset(asset)"
              >
                <img
                  v-if="thumbnails.has(asset.path)"
                  :src="thumbnails.get(asset.path)"
                  alt=""
                  width="34"
                  height="34"
                  loading="lazy"
                />{{ asset.path }}</button
              ><button
                :disabled="!active?.path"
                :aria-label="defaultT('markdown.copyAsset', { name: asset.name })"
                @click="copyReference(asset)"
              >
                <UiIcon name="copy" :size="16" />
              </button>
            </div>
            <button v-if="assetsShown < filteredAssets.length" @click="assetsShown += 40">
              {{ defaultT('markdown.moreAssets') }}
            </button></template
          >
          <small v-if="panel !== 'files' && !tree">{{ defaultT('markdown.needsWorkspace') }}</small>
        </div>
        <small
          v-if="panel === 'files' && tree"
          class="sidebar-summary"
          :title="defaultT('markdown.skipped')"
        >
          {{ defaultT('markdown.fileCount', { count: tree.files.length }) }}
        </small>
      </aside>
      <main
        ref="main"
        :inert="drawer || undefined"
        :class="{ 'split-view': active && !graphVisible && view === 'split' }"
        :style="{ '--source-width': width + '%' }"
      >
        <div class="workspace-heading">
          <header class="file-toolbar">
            <div class="file-buttons file-heading">
              <div class="document-name">
                <UiIcon :name="active ? 'file-text' : 'files'" :size="16" />
                <strong class="truncate" :title="active?.path ?? active?.name">
                  {{ active?.name ?? defaultT('markdown.workspace') }}
                </strong>
              </div>
              <button
                v-if="active && tabs.length === 1 && inWindow && !graphVisible"
                class="icon-button close-tab"
                :disabled="active.saving"
                :title="defaultT('markdown.closeTab', { name: active.name })"
                :aria-label="defaultT('markdown.closeTab', { name: active.name })"
                @click="close(active)"
              >
                <UiIcon name="close" :size="16" />
              </button>
              <button
                v-if="!inWindow"
                ref="sidebarButton"
                class="icon-button"
                :title="defaultT('common.sidebar')"
                :aria-label="defaultT('common.sidebar')"
                :aria-expanded="side"
                :aria-controls="side ? sidebarId : undefined"
                @pointerdown="rememberDrawerOrigin"
                @click="toggleSidebar"
              >
                <UiIcon name="layout-sidebar" :size="18" />
              </button>
              <button
                :title="defaultT('markdown.create')"
                :aria-label="defaultT('markdown.create')"
                @click="newDocument"
              >
                <UiIcon name="add" :size="18" />
                <span class="toolbar-text">{{ defaultT('markdown.newShort') }}</span>
              </button>
              <button
                :title="defaultT('markdown.open')"
                :aria-label="defaultT('markdown.open')"
                @click="pickDocument"
              >
                <UiIcon name="folder" :size="18" />
                <span class="toolbar-text">{{ defaultT('markdown.open') }}</span>
              </button>
            </div>
            <div class="file-buttons">
              <div v-if="active && !graphVisible && view !== 'split'" class="export-menu">
                <EditorMenu
                  :label="defaultT('documents.export')"
                  icon="download"
                  :icon-only="narrow"
                  :entries="exportEntries"
                  :visible="visible && !drawer"
                  :is-foreground="isForeground"
                  @select="selectExport"
                />
              </div>
              <button
                v-if="active && saveActions[0]"
                :class="{ primary: active.dirty }"
                :disabled="active.saving"
                :title="defaultT(saveActions[0].label)"
                :aria-label="defaultT(saveActions[0].label)"
                @click="save(active, saveActions[0].as)"
              >
                <UiIcon
                  :name="
                    active.saving
                      ? 'loader'
                      : saveActions[0].label === 'documents.save'
                        ? 'confirm'
                        : 'download'
                  "
                  :size="18"
                />
                <span class="save-label">{{
                  defaultT(active.saving ? 'documents.saving' : saveActions[0].label)
                }}</span>
              </button>
              <button
                class="icon-button"
                :title="defaultT('markdown.fileActions')"
                :aria-label="defaultT('markdown.fileActions')"
                aria-haspopup="menu"
                :aria-expanded="!!fileMenu"
                @click="openFileMenu"
              >
                <UiIcon name="more" :size="18" />
              </button>
            </div>
          </header>
          <header v-if="active && !graphVisible && view === 'split'" class="preview-heading">
            <UiIcon name="show" :size="18" />
            <strong>{{ defaultT('markdown.mode.preview') }}</strong>
            <div class="export-menu">
              <EditorMenu
                :label="defaultT('documents.export')"
                icon="download"
                :entries="exportEntries"
                :visible="visible && !drawer"
                :is-foreground="isForeground"
                @select="selectExport"
              />
            </div>
          </header>
        </div>
        <div
          class="tabs"
          ref="tabBar"
          v-if="tabs.length > 1 || (tabs.length && (!inWindow || graphVisible))"
        >
          <div v-for="tab in tabs" :key="tab.id" :aria-current="active === tab">
            <button
              class="tab-name"
              @click="
                active = tab;
                if (panel === 'graph') panel = 'files';
              "
              :title="tab.path ?? tab.name"
              :aria-label="tab.dirty ? defaultT('markdown.tabDraft', { name: tab.name }) : tab.name"
            >
              <span v-if="tab.dirty" class="draft-dot" aria-hidden="true"></span>
              <span class="truncate">{{ tab.name }}</span>
            </button>
            <button
              class="icon-button close-tab"
              :title="defaultT('markdown.closeTab', { name: tab.name })"
              :aria-label="defaultT('markdown.closeTab', { name: tab.name })"
              @click="close(tab)"
            >
              <UiIcon name="close" :size="16" />
            </button>
          </div>
        </div>
        <GraphPanel
          v-if="visible && graphVisible"
          :knowledge-graph="graph"
          :active-path="active?.path"
          :open-document="
            (p) => {
              locate(p);
              panel = 'files';
            }
          "
        />
        <div v-else-if="!active" class="welcome">
          <AppIcon name="markdown" size="74px" />
          <h2>{{ tree?.root.name ?? defaultT('markdown.workspace') }}</h2>
          <p>{{ tree ? defaultT('markdown.selectHint') : defaultT('markdown.intro') }}</p>
          <small>{{ defaultT('documents.browserOnly') }}</small>
          <div class="tools">
            <button class="primary" @click="create()">
              {{ defaultT('markdown.create') }}</button><button @click="files.pick()">
              {{ defaultT('files.pick') }}</button
            ><button v-if="available" @click="folder()">
              {{ defaultT('markdown.pickFolder') }}
            </button>
          </div>
          <small v-if="!available">{{ defaultT('markdown.noDirectory') }}</small>
          <div v-for="(h, index) in history" :key="index">
            <button @click="folder(h)">
              {{ defaultT('markdown.recent', { name: h.name }) }}</button><button
              :title="defaultT('markdown.removeHistory')"
              @click="remember(h, true)"
            >
              ×
            </button>
          </div>
          <div v-for="draft in drafts" :key="draft.id">
            <button @click="create(draft)">
              {{ defaultT('markdown.restore', { name: draft.name }) }}</button><button
              :title="defaultT('markdown.deleteDraft')"
              @click="forgetDraft(draft.id)"
            >
              ×
            </button>
          </div>
        </div>
        <div v-if="tabs.length" v-show="active && !graphVisible" class="document">
          <div class="panes">
            <section class="source-pane" :class="{ 'preview-only': view === 'preview' }">
              <div v-if="active" class="bar editor-toolbar">
                <div
                  v-if="sourceVisible"
                  class="format-tools"
                  role="group"
                  :aria-label="defaultT('markdown.formatTools')"
                >
                  <button
                    v-for="action in ['undo', 'redo'] as const"
                    :key="action"
                    class="icon-button"
                    :title="defaultT('documents.' + action)"
                    :aria-label="defaultT('documents.' + action)"
                    :disabled="!canInsert"
                    @click="insertBlock(action)"
                  >
                    <UiIcon :name="action" :size="18" />
                  </button>
                  <button
                    v-for="action in formatButtons"
                    :key="action.label"
                    class="icon-button"
                    :title="defaultT(action.label)"
                    :aria-label="defaultT(action.label)"
                    :disabled="!canInsert"
                    @click="insert(action.before, action.after)"
                  >
                    <UiIcon v-if="action.icon" :name="action.icon" :size="18" />
                    <span v-else aria-hidden="true" class="heading-mark">H₂</span>
                  </button>
                  <button
                    v-for="action in blockTools"
                    :key="action.id"
                    class="icon-button"
                    :title="defaultT('markdown.' + action.id)"
                    :aria-label="defaultT('markdown.' + action.id)"
                    :disabled="!canInsert"
                    @click="insertBlock(action.id)"
                  >
                    <UiIcon :name="action.icon" :size="18" />
                  </button>
                  <button
                    v-if="active.path"
                    class="icon-button"
                    :title="defaultT('markdown.insertImage')"
                    :aria-label="defaultT('markdown.insertImage')"
                    :disabled="!canInsert"
                    @click="sourceFor() && attachment?.click()"
                  >
                    <UiIcon name="image" :size="18" />
                  </button>
                </div>
                <EditorMenu
                  v-if="sourceVisible"
                  :label="defaultT('markdown.moreFormats')"
                  icon-only
                  icon="more"
                  :entries="blockEntries"
                  :visible="visible"
                  :is-foreground="isForeground"
                  @select="insertBlock"
                />
                <input
                  hidden
                  ref="attachment"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  @change="attach()"
                />
                <small v-if="sourceVisible && previewTarget" class="target-hint" role="status">{{
                  defaultT('markdown.targetSource')
                }}</small>
                <span class="grow"></span>
                <div class="view-controls" role="group" :aria-label="defaultT('markdown.viewMode')">
                  <button
                    type="button"
                    class="icon-button find-trigger"
                    :title="defaultT('markdown.find')"
                    :aria-label="defaultT('markdown.find')"
                    :aria-expanded="finding"
                    @click="showFind"
                  >
                    <UiIcon name="search" :size="18" />
                  </button>
                  <div class="view-modes">
                    <button
                      v-for="m in modes"
                      v-show="!narrow || m !== 'split'"
                      :key="m"
                      :title="defaultT('markdown.mode.' + m)"
                      :aria-label="defaultT('markdown.mode.' + m)"
                      :aria-pressed="m === view"
                      @click="chooseMode(m)"
                    >
                      <UiIcon :name="modeIcons[m]" :size="17" />
                    </button>
                  </div>
                </div>
              </div>
              <div
                v-if="finding"
                class="bar find-bar"
                role="search"
                :aria-label="defaultT('markdown.find')"
              >
                <input
                  ref="findBox"
                  type="search"
                  v-model="find"
                  :aria-label="defaultT('markdown.find')"
                  :placeholder="defaultT('markdown.find')"
                  @keydown.enter="findOnEnter"
                />
                <span v-if="match" class="match-count" role="status"
                  >{{ match.index }} / {{ match.total }}</span
                >
                <button class="find-next" :disabled="!find" @click="findNext">
                  {{ defaultT('markdown.next') }}
                </button>
                <button
                  class="icon-button"
                  :title="defaultT('common.close')"
                  :aria-label="defaultT('common.close')"
                  @click="closeFind"
                >
                  <UiIcon name="close" :size="18" />
                </button>
              </div>
              <div
                class="source-scroll"
                v-show="view !== 'preview'"
                :class="{ nowrap: numbers || !wrap }"
                :style="{ '--source-size': fontSize + 'px', '--line-height': lineHeight + 'px' }"
              >
                <div v-if="sourceVisible && numbers" class="gutter-clip" aria-hidden="true">
                  <pre
                    class="line-gutter"
                    :style="{ transform: 'translateY(-' + (scrollTop % lineHeight) + 'px)' }"
                    >{{ gutter }}</pre>
                </div>
                <div v-if="finding" class="find-mirror" ref="findMirror" aria-hidden="true"></div>
                <textarea
                  v-for="tab in tabs"
                  :key="tab.id"
                  :ref="
                    (e) =>
                      e ? editors.set(tab.id, e as HTMLTextAreaElement) : editors.delete(tab.id)
                  "
                  v-show="tab === active && view !== 'preview'"
                  :value="tab.text"
                  :readonly="tab.locked"
                  @scroll="scrollPane"
                  @paste="receiveImage"
                  @drop="receiveImage"
                  :placeholder="defaultT('markdown.writeHint')"
                  :aria-label="tab.name"
                  spellcheck="false"
                  @input="
                    change(tab, ($event.target as HTMLTextAreaElement).value);
                    track(tab);
                  "
                  @focus="targetSource(tab)"
                  @pointerdown="targetSource(tab)"
                  @keyup="track(tab)"
                  @click="track(tab)"
                ></textarea>
              </div>
            </section>
            <EditorSeparator
              v-if="view === 'split'"
              v-model="splitWidth"
              :min="25"
              :max="75"
              :initial="48"
            />
            <DocumentPreview
              v-if="visible && active && !graphVisible && view !== 'edit'"
              ref="preview"
              @scroll="scrollPane"
              :key="active.id"
              :text="active.text"
              :path="active.path"
              :assets="tree?.assets"
              :reading="view === 'preview'"
              @pointerdown.left="targetPreview"
              @focusin="targetPreview"
              @link="link"
            />
          </div>
        </div>
      </main>
    </div>
    <footer class="status-bar" :inert="drawer || undefined">
      <button
        v-if="available"
        class="workspace-switch"
        :title="defaultT('markdown.openFolder')"
        :aria-label="defaultT('markdown.openFolder')"
        @click="folder()"
      >
        <UiIcon name="folder" :size="16" />
        <span>{{ tree?.root.name ?? defaultT('markdown.openFolder') }}</span>
      </button>
      <EditorMenu
        v-if="history.length"
        :label="defaultT('markdown.recentWorkspaces')"
        icon="clock"
        icon-only
        :entries="recentWorkspaces"
        :visible="visible && !drawer"
        :is-foreground="isForeground"
        @select="openRecentWorkspace"
      />
      <span v-if="indexing" class="index-status" role="status">
        {{ defaultT('markdown.indexing') }}
        <button @click="stopIndex">{{ defaultT('common.cancel') }}</button>
      </span>
      <template v-if="active">
        <span class="status-file">
          <UiIcon name="file-text" :size="14" />
          <span class="truncate" :title="active.path ?? active.name">{{ active.name }}</span>
        </span>
        <span
          class="save-state"
          role="status"
          :title="documentStatus"
          :data-unsaved="active.dirty || undefined"
          >{{ documentStatus }}</span
        >
        <span class="grow"></span>
        <span class="position char-count">{{
          defaultT('markdown.charCount', { count: active.text.length })
        }}</span>
        <span class="position">{{ cursor }}</span>
        <select v-model.number="fontSize" :aria-label="defaultT('markdown.fontSetting')">
          <option v-for="size in fontSizes" :key="size" :value="size">
            {{ defaultT('markdown.fontSize', { size }) }}
          </option>
        </select>
        <select
          :value="active.autoDelay ?? 0"
          :aria-label="defaultT('documents.autoWrite')"
          :disabled="!active.session?.handle?.createWritable || active.locked || active.saving"
          @change="active.autoDelay = Number(($event.target as HTMLSelectElement).value)"
        >
          <option :value="0">{{ defaultT('markdown.autoWriteOff') }}</option>
          <option v-for="ms in autoWriteDelays" :key="ms" :value="ms">
            {{ defaultT('markdown.delay', { n: ms / 1000 }) }}
          </option>
        </select>
        <label>
          <input type="checkbox" :checked="wrap && !numbers" @change="toggleWrap" />
          {{ defaultT('markdown.wrap') }}
        </label>
        <label :title="defaultT('markdown.numbers')">
          <input v-model="numbers" type="checkbox" />
          {{ defaultT('markdown.lineNumbers') }}
        </label>
        <label>
          <input v-model="sync" type="checkbox" />
          {{ defaultT('markdown.sync') }}
        </label>
        <button
          class="icon-button"
          :title="defaultT(active.locked ? 'markdown.locked' : 'markdown.lock')"
          :aria-label="defaultT('markdown.lock')"
          :aria-pressed="!!active.locked"
          @click="toggleLock(active)"
        >
          <UiIcon :name="active.locked ? 'lock' : 'unlock'" :size="16" />
        </button>
      </template>
    </footer>
    <Teleport v-if="fileMenu" :to="fileMenu.portal">
      <ContextMenu
        :anchor="fileMenu.trigger"
        placement="left-start"
        :entries="fileMenuEntries"
        :layer="fileMenu.layer"
        :return-target="fileMenu.trigger"
        :owner-active="ownsMenu"
        :draggable="false"
        :aria-label="defaultT('markdown.fileActions')"
        @select="chooseFileAction"
        @close="fileMenu = undefined"
      />
    </Teleport>
    <Teleport v-if="menu" :to="menu.portal">
      <ContextMenu
        :key="menu.node.path"
        :entries="actions"
        :x="menu.x"
        :y="menu.y"
        :return-target="menu.trigger"
        :layer="menu.layer"
        :owner-active="ownsMenu"
        data-ignore-space-lock
        @close="menu = undefined"
        @select="modify"
      />
    </Teleport>
  </section>
</template>
<style scoped>
.work {
  --md-action-size: 32px;
  --md-sidebar-width: 218px;
  --md-rail-width: 52px;
  --md-header-height: 46px;
  --md-heading-bg: color-mix(in srgb, var(--surface), var(--bg) 35%);
  --md-side-bg: color-mix(in srgb, var(--surface), var(--bg) 68%);
  --desktop-nav-height: 38px;
  --desktop-search-height: 36px;
  --desktop-control-radius: var(--radius-control-compact);
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  color: var(--text);
  background: var(--surface);
  font-size: var(--text-control-size);
  container-type: inline-size;
}
.file-toolbar,
.preview-heading,
.sidebar-heading,
.workspace-actions,
.file-buttons,
.document-name,
.tools,
.bar,
.format-tools,
.view-controls,
.view-modes,
.tabs,
.tabs > div,
footer,
.status-file,
.workspace-switch,
.index-status {
  display: flex;
  align-items: center;
  min-width: 0;
}
.workspace-heading {
  display: flex;
  flex: none;
  background: var(--md-heading-bg);
  border-bottom: 1px solid var(--meowv-os-divider);
}
.file-toolbar,
.preview-heading,
.sidebar-heading {
  min-height: var(--md-header-height);
  gap: 8px;
  padding: 4px 12px;
}
.file-toolbar {
  flex: 1 1 0;
  justify-content: space-between;
}
.split-view .file-toolbar {
  flex: 0 0 var(--source-width);
}
.preview-heading {
  flex: 1 1 0;
  border-inline-start: 1px solid var(--meowv-os-divider);
}
.preview-heading .export-menu {
  margin-inline-start: auto;
}
.export-menu {
  display: flex;
  background: var(--meowv-os-input-bg);
  border-radius: var(--radius-control-compact);
}
.file-toolbar .file-buttons {
  flex: none;
  gap: 4px;
}
.file-toolbar .file-heading {
  flex: 1 1 0;
}
.document-name,
.workspace-switch,
.status-file {
  gap: 7px;
}
.document-name {
  flex: 1;
  font-size: var(--text-body-size);
}
.document-name svg,
.status-file svg {
  flex: none;
}
.file-heading .toolbar-text {
  display: none;
}
.file-toolbar button,
.bar button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  white-space: nowrap;
}
.file-toolbar button:not(.icon-button) {
  min-width: var(--md-action-size);
}
.file-toolbar button[aria-expanded='true'][aria-haspopup='menu'] {
  background: var(--meowv-os-selected);
  color: var(--text);
}
.icon-button {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: var(--md-action-size);
  padding: 0;
}
button,
select,
input[type='search'] {
  min-height: var(--md-action-size);
  padding: 4px 8px;
  border-radius: var(--radius-control-compact);
}
button > svg {
  flex: none;
}
button:hover:not(:disabled),
select:hover:not(:disabled) {
  background: var(--meowv-os-hover);
}
button:disabled {
  opacity: 0.45;
}
button.primary {
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
  font-weight: 600;
}
button.primary:hover:not(:disabled) {
  background: var(--meowv-os-accent);
  text-decoration: underline;
}
.layout,
main,
.document,
.panes,
.source-scroll {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.layout {
  position: relative;
  display: flex;
}
main,
.document {
  display: flex;
  flex-direction: column;
  background: var(--surface);
}
main {
  overflow: hidden;
}
.activity-bar {
  display: flex;
  flex: 0 0 var(--md-rail-width);
  flex-direction: column;
  gap: 6px;
  padding: 7px 5px;
  overflow: auto;
  background: var(--md-side-bg);
  border-inline-end: 1px solid var(--meowv-os-divider);
}
.activity-bar button {
  display: grid;
  flex: none;
  place-items: center;
  min-height: 40px;
  color: var(--text-muted);
}
.activity-bar button:hover:not(:disabled) {
  background: var(--meowv-os-accent-hover);
}
.activity-bar button[aria-pressed='true'] {
  color: var(--meowv-os-accent);
  background: var(--meowv-os-selected);
}
aside {
  display: flex;
  flex: none;
  flex-direction: column;
  --panel-width: var(--md-sidebar-width);
  width: var(--panel-width);
  min-height: 0;
  background: var(--md-side-bg);
  border-inline-end: 1px solid var(--meowv-os-divider);
}
aside.drawer-panel {
  position: absolute;
  z-index: 3;
  inset-block: 0;
  inset-inline-start: var(--md-rail-width);
  width: min(260px, calc(100% - var(--md-rail-width) - 24px));
  background: var(--surface);
  box-shadow: var(--panel-shadow);
}
.dismiss.desktop-sidebar-backdrop {
  z-index: 2;
  inset-inline-start: var(--md-rail-width);
}
.dismiss.desktop-sidebar-backdrop:hover {
  background: var(--meowv-os-scrim);
}
.sidebar-heading {
  flex: none;
  justify-content: space-between;
  background: var(--md-heading-bg);
  border-bottom: 1px solid var(--meowv-os-divider);
}
.sidebar-heading strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sidebar-summary {
  padding: 8px 14px;
  border-top: 1px solid var(--meowv-os-divider);
}
.scroll {
  flex: 1;
  min-height: 0;
  padding: 8px 8px 12px;
}
.workspace-actions {
  flex: none;
  gap: 1px;
}
.scroll > select {
  width: 100%;
  margin: 3px 0;
  background: var(--meowv-os-input-bg);
}
.scroll > :is(.row, .result) {
  width: 100%;
  text-align: start;
}
.scroll > .row {
  gap: 7px;
  font-size: var(--text-body-size);
}
.scroll > .row[aria-current='page'] {
  font-weight: 600;
}
.result {
  display: grid;
  gap: 4px;
  overflow-wrap: anywhere;
}
.tabs {
  flex: none;
  gap: 4px;
  overflow: auto hidden;
  padding-inline: 8px;
  min-height: 36px;
  overscroll-behavior-inline: contain;
  scrollbar-width: thin;
  background: color-mix(in srgb, var(--surface), var(--bg) 42%);
  border-bottom: 1px solid var(--meowv-os-divider);
}
.tabs > div {
  flex: none;
  border-radius: var(--radius-control-compact);
}
.tabs > div[aria-current='true'] {
  background: var(--meowv-os-selected);
}
.tabs > div[aria-current='true'] .tab-name {
  font-weight: 600;
}
.tab-name {
  max-width: min(210px, 48cqi);
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-control-size);
}
.draft-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--text-muted);
}
.tabs .close-tab {
  padding: 0;
}
.bar {
  flex: none;
  gap: 6px;
  min-height: 40px;
  padding: 3px 9px;
  border-bottom: 1px solid var(--meowv-os-divider);
}
.editor-toolbar {
  background: var(--md-heading-bg);
  overflow: auto hidden;
  scrollbar-width: thin;
}
.asset-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.asset-row .row {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.asset-row img {
  object-fit: contain;
  flex: none;
}
.asset-row button:last-child {
  padding: 8px;
}
.format-tools {
  flex: 0 1 auto;
  gap: 2px;
  overflow: auto hidden;
  scrollbar-width: thin;
}
.heading-mark {
  font-size: var(--text-body-size);
  font-weight: var(--font-weight-semibold);
}
.target-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.view-controls {
  flex: none;
  gap: 6px;
}
.view-modes {
  flex: none;
  gap: 2px;
  padding: 1px;
  border-radius: var(--radius-control-compact);
  background: var(--meowv-os-input-bg);
}
.view-modes button {
  width: var(--md-action-size);
  padding: 0;
}
.view-modes button[aria-pressed='true'] {
  color: var(--text);
  background: var(--meowv-os-selected);
  font-weight: 600;
  box-shadow: inset 0 -2px var(--meowv-os-accent);
}
.find-bar {
  gap: 6px;
}
.find-bar input {
  flex: 1;
  min-width: 0;
  padding-inline: 10px;
  background: var(--meowv-os-input-bg);
}
.match-count {
  flex: none;
  min-width: 4ch;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
  text-align: center;
}
.find-next:not(:disabled) {
  background: var(--meowv-os-hover);
}
.welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  gap: 12px;
  height: 100%;
  overflow: auto;
  padding: 20px;
  text-align: center;
}
.welcome h2 {
  color: var(--text);
  font-size: var(--text-title-size);
  font-weight: var(--font-weight-semibold);
}
.welcome .tools {
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.welcome p,
small,
footer {
  color: var(--text-muted);
}
.welcome button:not(.primary) {
  background: var(--meowv-os-input-bg);
}
.panes {
  display: flex;
  overflow: hidden;
}
.panes:has(.preview-only) {
  flex-direction: column;
}
.source-pane {
  display: flex;
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
}
.split-view .source-pane {
  flex: 0 0 var(--source-width);
}
.source-pane.preview-only {
  flex: none;
}
.source-scroll {
  position: relative;
  display: flex;
  overflow: hidden;
  --editor-gutter: clamp(15px, 2cqi, 24px);
}
.find-mirror {
  position: absolute;
  top: 0;
  left: 0;
  height: 0;
  visibility: hidden;
  pointer-events: none;
  overflow: hidden;
  contain: strict;
  transition-property: none;
}
.source-scroll textarea,
.find-mirror {
  padding: 16px var(--editor-gutter);
  resize: none;
  outline: none;
  user-select: text;
  font:
    var(--source-size)/var(--line-height) ui-monospace,
    monospace;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
.source-scroll.nowrap :is(textarea, .find-mirror) {
  white-space: pre;
  overflow-wrap: normal;
}
.gutter-clip {
  flex: none;
  width: 6ch;
  overflow: hidden;
  pointer-events: none;
  color: var(--text-muted);
  font: var(--source-size)/var(--line-height) monospace;
  user-select: none;
}
.line-gutter {
  padding: 16px 0 0;
  margin: 0;
  text-align: right;
  font: inherit;
}
.source-scroll textarea:focus-visible {
  box-shadow: inset 0 3px var(--meowv-os-accent);
}
.source-scroll textarea::placeholder {
  color: var(--text-muted);
  opacity: 1;
}
.source-scroll textarea {
  flex: 1;
  min-width: 0;
  background: var(--surface);
}
article {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
footer {
  flex: none;
  min-height: 34px;
  overflow: auto hidden;
  gap: 7px;
  padding: 0 9px;
  border-top: 1px solid var(--meowv-os-divider);
  background: var(--md-heading-bg);
  font-size: var(--text-caption-size);
  scrollbar-width: thin;
  white-space: nowrap;
}
.status-bar > :is(button, select, label, .position, .status-file, .index-status) {
  flex: none;
}
.status-bar > :is(button, select) {
  min-height: 30px;
}
.status-bar > :is(select, label, .position, .status-file) {
  padding-inline-start: 8px;
  border-inline-start: 1px solid var(--meowv-os-divider);
}
.status-bar label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.status-bar input {
  accent-color: var(--meowv-os-accent);
}
.status-file {
  max-width: 160px;
  color: var(--text-secondary);
}
.position {
  flex: none;
  font-variant-numeric: tabular-nums;
}
.save-state {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.save-state[data-unsaved] {
  font-weight: var(--font-weight-medium);
}
@container (max-width: 520px) {
  .toolbar-text,
  .editor-toolbar .find-trigger,
  .char-count {
    display: none;
  }
  .file-toolbar,
  .bar {
    padding-inline: 8px;
  }
}
@container (max-width: 900px) {
  .file-toolbar .save-label {
    display: none;
  }
}
@media (pointer: coarse) {
  .work {
    --md-action-size: 44px;
    --desktop-search-height: 44px;
    --desktop-nav-height: 44px;
  }
  .editor-toolbar {
    gap: 4px;
  }
  .view-modes button {
    min-width: 44px;
    padding-inline: 6px;
  }
}
:is(button, select, input[type='search']):focus-visible:not(:disabled) {
  background: var(--meowv-os-focus);
}
button.primary:focus-visible:not(:disabled) {
  background: color-mix(in srgb, var(--meowv-os-accent) 82%, var(--text));
  box-shadow: inset 0 -2px var(--meowv-os-accent-ink);
}
@media (forced-colors: active) {
  button.primary,
  .tabs > div[aria-current='true'] {
    forced-color-adjust: none;
    color: HighlightText;
    background: Highlight;
  }
  .tabs > div[aria-current='true'] button:focus-visible {
    box-shadow: inset 0 -2px HighlightText;
  }
  :is(button, select, input[type='search']):focus-visible:not(:disabled),
  button.primary:focus-visible:not(:disabled) {
    forced-color-adjust: none;
    color: HighlightText;
    background: Highlight;
  }
  :is(.view-modes button[aria-pressed='true'], nav button[aria-pressed='true']):not(
    :focus-visible
  ) {
    forced-color-adjust: none;
    color: CanvasText;
    background: Canvas;
    box-shadow: inset 0 -2px Highlight;
  }
  .draft-dot {
    background: ButtonText;
  }
}
</style>
