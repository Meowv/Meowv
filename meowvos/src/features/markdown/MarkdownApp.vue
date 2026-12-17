<script setup lang="ts">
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
} from 'vue';
import type { WindowFiles } from '@/contracts/files';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { UiIcon, AppIcon } from '@/shared/icons';
import { showToast } from '@/shared/composables/useToast';
import { documentSaveActions } from '@/shared/documents/fileActions';
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import { windowContextMenuPosition, type WindowContextMenuPosition } from '@/shared/ui/contextMenu';
import DocumentPreview from './DocumentPreview.vue';
import { nextMatch, revealMatch, type FindHit } from './services/find';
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
const tabBar = ref<HTMLElement>(),
  body = ref<HTMLElement>(),
  search = ref<HTMLInputElement>(),
  attachment = ref<HTMLInputElement>();
const editors = new Map<string, HTMLTextAreaElement>();
const modes = ['edit', 'split', 'preview'] as const;
const main = ref<HTMLElement>();
const narrow = ref(false);
watch(main, (element, _, cleanup) => {
  if (!element || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width > 0) narrow.value = entry.contentRect.width < 620;
  });
  observer.observe(element);
  cleanup(() => observer.disconnect());
});
const mode = ref<(typeof modes)[number]>('split'),
  width = ref(48),
  panel = ref('files'),
  side = ref(false),
  find = ref(''),
  finding = ref(false),
  tag = ref(''),
  category = ref('');
const view = computed(() => (narrow.value && mode.value === 'split' ? 'edit' : mode.value));
const background = ref(document.hidden);
const visible = computed(() => props.visible && !background.value);
function updateVisibility() {
  background.value = document.hidden;
}
document.addEventListener('visibilitychange', updateVisibility);
window.addEventListener('pagehide', flushDrafts);
const graphVisible = computed(() => side.value && panel.value === 'graph');
const preview = ref<InstanceType<typeof DocumentPreview>>();
const previewTarget = ref(false);
const sourceVisible = computed(() => view.value !== 'preview' && !graphVisible.value);
const canInsert = computed(() => sourceVisible.value && !previewTarget.value);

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
const panels = ['files', 'search', 'tags', 'assets', 'graph'];
const formats: ExportExtension[] = ['md', 'html', 'pdf', 'png', 'docx'];
const expanded = ref(new Set<string>());
const menu = shallowRef<WindowContextMenuPosition & { node: WorkspaceNode }>();
const ownsMenu = () => props.visible && (props.isForeground?.() ?? true);
watch(ownsMenu, (on) => {
  if (!on) menu.value = undefined;
});
function openWorkspaceMenu(node: WorkspaceNode, event: MouseEvent) {
  const position = windowContextMenuPosition(event);
  if (position && ownsMenu()) menu.value = { ...position, node };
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
void storage
  ?.getJson<number>('markdown-split')
  .catch(() => null)
  .then((n) => {
    if (n && n >= 25 && n <= 75) width.value = n;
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
function choosePanel(name: string) {
  panel.value = name;
  side.value = true;
  if (name === 'search') void nextTick(() => search.value?.focus());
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
  }
});
watch(active, async (t) => {
  flushDrafts();
  finding.value = false;
  previewTarget.value = false;
  await nextTick();
  if (!t || !visible.value) return;
  track(t);
  editors.get(t.id)?.focus();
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
  const root = tree.value;
  try {
    const file = await node.handle.getFile();
    if (!alive || root !== tree.value) return;
    if (node.category === 'markdown') await openFile(file, node.handle, node.path);
    else await props.files.openWith({ file, handle: node.handle, source: 'app' });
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
function insertAsset(asset: WorkspaceFileNode) {
  const path = active.value?.path;
  if (!path) return;
  const parts = path.split('/').slice(0, -1),
    dest = asset.path.split('/');
  while (parts.length && parts[0] === dest[0]) {
    parts.shift();
    dest.shift();
  }
  insert(formatMarkdownImageReference(asset.name, '../'.repeat(parts.length) + dest.join('/')));
}
async function attach() {
  const input = attachment.value,
    file = input?.files?.[0],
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
    await fs.createFile(parent, file.name, file);
    if (!alive || tab !== active.value || root !== tree.value?.root) return;
    insert(formatMarkdownImageReference(file.name, file.name));
    await load(root.handle);
  } catch (e) {
    report(e);
  }
}
function findOnEnter(event: KeyboardEvent) {
  if (!visible.value || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  findNext();
}
const findMirror = ref<HTMLElement>();
const match = shallowRef<FindHit>();
watch([find, finding, () => active.value?.text], () => {
  match.value = undefined;
});
watch(
  [findMirror, active],
  ([mirror, tab], _, cleanup) => {
    const input = tab && editors.get(tab.id);
    if (!input || !mirror || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (match.value && visible.value) revealMatch(input, mirror, match.value);
    });
    observer.observe(input);
    cleanup(() => observer.disconnect());
  },
  { flush: 'post' },
);
function findNext() {
  const tab = active.value;
  if (!tab || !find.value || !sourceVisible.value) return;
  const input = editors.get(tab.id);
  if (!input) return;
  const hit = nextMatch(input.value, find.value, input.selectionEnd);
  match.value = hit;
  if (!hit) {
    showToast(defaultT('markdown.noMatch'));
    return;
  }
  input.focus({ preventScroll: true });
  input.setSelectionRange(hit.start, hit.end, input.selectionDirection);
  track(tab);
  if (findMirror.value) revealMatch(input, findMirror.value, hit);
}
function closeFind() {
  finding.value = false;
  if (active.value && sourceVisible.value)
    editors.get(active.value.id)?.focus({ preventScroll: true });
}
const findBox = ref<HTMLInputElement>();
function keys(e: KeyboardEvent) {
  if (!visible.value || e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Escape' && finding.value) {
    e.preventDefault();
    closeFind();
    return;
  }
  if (!e.metaKey && !e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === 's' && active.value) {
    e.preventDefault();
    void save(active.value, e.shiftKey);
  }
  if (k === 'f') {
    e.preventDefault();
    if (e.shiftKey) choosePanel('search');
    else if (active.value) {
      finding.value = true;
      if (mode.value === 'preview') mode.value = 'edit';
      void nextTick(() => findBox.value?.focus());
    }
  }
}
function resize(event: PointerEvent) {
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture(event.pointerId);
  handle.onpointermove = (e) => {
    const box = body.value!.getBoundingClientRect();
    width.value = Math.max(25, Math.min(75, ((e.clientX - box.left) * 100) / box.width));
  };
  handle.onlostpointercapture = () => {
    handle.onpointermove = null;
    void storage?.setJson('markdown-split', width.value).catch(() => {});
  };
}
async function exportDoc(event: Event) {
  const select = event.target as HTMLSelectElement,
    format = select.value as ExportExtension,
    tab = active.value;
  select.value = '';
  if (!tab || !format) return;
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
</script>
<template>
  <section class="work" @keydown="keys" @dragover="files.drop" @drop="files.drop">
    <header>
      <button
        :title="defaultT('common.sidebar')"
        :aria-label="defaultT('common.sidebar')"
        @click="side = !side"
      >
        <UiIcon name="layout-sidebar" :size="18" />
      </button>
      <button @click="create()">{{ defaultT('documents.new') }}</button><button
        @click="files.pick()"
      >
        {{ defaultT('markdown.open') }}
      </button>
      <button v-if="available" @click="folder()">{{ defaultT('markdown.openFolder') }}</button>
      <button @click="files.recent()">{{ defaultT('files.recent') }}</button>
      <span class="grow"></span>
      <template v-if="active">
        <button
          v-for="action in saveActions"
          :key="action.label"
          :disabled="active.saving"
          @click="save(active, action.as)"
        >
          {{ defaultT(action.label) }}
        </button>
        <button v-if="active.session?.handle" @click="reload(active)">
          {{ defaultT('markdown.reload') }}
        </button>
        <select :aria-label="defaultT('documents.export')" value="" @change="exportDoc">
          <option value="">{{ defaultT('documents.export') }}</option>
          <option v-for="format in formats" :key="format" :value="format">
            {{ format.toUpperCase() }}
          </option>
        </select>
      </template>
    </header>
    <div class="layout">
      <aside v-if="side">
        <nav>
          <button v-for="p in panels" :key="p" :aria-pressed="panel === p" @click="choosePanel(p)">
            {{ defaultT('markdown.panel.' + p) }}
          </button>
        </nav>
        <div class="scroll">
          <template v-if="panel === 'files'">
            <template v-if="tree">
              <b>{{ tree.root.name }}</b>
              <div class="tools">
                <button @click="modify('new', tree.root)">
                  {{ defaultT('markdown.addDocument') }}</button><button
                  @click="modify('folder', tree.root)"
                >
                  {{ defaultT('markdown.addDirectory') }}</button
                ><button :disabled="modifying" @click="load(tree.root.handle).catch(report)">
                  {{ defaultT('documents.refresh') }}
                </button>
              </div>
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
              <button
                class="row"
                v-for="{ node, depth } in nodes"
                :key="node.path"
                :title="node.path"
                :style="{ paddingLeft: depth * 14 + 6 + 'px' }"
                :aria-pressed="active?.path === node.path"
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
                /><span class="truncate">{{ node.name }}</span>
              </button>
              <small>{{ defaultT('markdown.skipped') }}</small>
            </template>
            <button v-else-if="available" @click="folder()">
              {{ defaultT('markdown.pickFolder') }}
            </button>
          </template>
          <template v-if="panel === 'search'"
            ><input
              type="search"
              ref="search"
              :placeholder="defaultT('markdown.search')"
              v-model="query"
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
          <template v-if="panel === 'assets'"
            ><button
              v-for="asset in tree?.assets"
              :key="asset.path"
              :disabled="!active?.path || !canInsert"
              class="row"
              :title="defaultT(canInsert ? 'markdown.insertImage' : 'markdown.targetSource')"
              @click="insertAsset(asset)"
            >
              {{ asset.path }}
            </button></template
          >
          <small v-if="panel !== 'files' && !tree">{{ defaultT('markdown.needsWorkspace') }}</small>
        </div>
      </aside>
      <main ref="main">
        <div class="tabs" ref="tabBar" v-if="tabs.length">
          <div v-for="tab in tabs" :key="tab.id" :aria-current="active === tab">
            <button
              @click="
                active = tab;
                if (panel === 'graph') panel = 'files';
              "
              :title="tab.path ?? tab.name"
            >
              {{ tab.dirty ? '● ' : '' }}{{ tab.name }}</button
            ><button
              :aria-label="defaultT('markdown.closeTab', { name: tab.name })"
              @click="close(tab)"
            >
              ×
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
          <div v-if="active" class="tools bar">
            <template v-if="sourceVisible">
              <button
                :title="defaultT('markdown.heading')"
                :disabled="!canInsert"
                @click="insert('## ')"
              >
                H₂
              </button>
              <button
                :title="defaultT('markdown.bold')"
                :disabled="!canInsert"
                @click="insert('**', '**')"
              >
                <b>B</b>
              </button>
              <button
                :title="defaultT('markdown.italic')"
                :disabled="!canInsert"
                @click="insert('*', '*')"
              >
                <i>I</i>
              </button>
              <button :disabled="!canInsert" @click="insert('[', '](https://)')">
                {{ defaultT('markdown.link') }}
              </button>
              <button
                v-if="active.path"
                :disabled="!canInsert"
                @click="sourceFor() && attachment?.click()"
              >
                {{ defaultT('markdown.insertImage') }}
              </button>
              <small v-if="!canInsert" role="status">{{ defaultT('markdown.targetSource') }}</small>
            </template>
            <input
              hidden
              ref="attachment"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              @change="attach"
            />
            <span class="grow"></span
            ><button
              v-for="m in modes"
              v-show="!narrow || m !== 'split'"
              :key="m"
              :aria-pressed="m === view"
              @click="chooseMode(m)"
            >
              {{ defaultT('markdown.mode.' + m) }}
            </button>
          </div>
          <div v-if="finding" class="tools bar">
            <input
              ref="findBox"
              type="search"
              v-model="find"
              :placeholder="defaultT('markdown.find')"
              @keydown.enter="findOnEnter"
            />
            <span v-if="match" role="status">{{ match.index }} / {{ match.total }}</span>
            <button @click="findNext">{{ defaultT('markdown.next') }}</button>
            <button @click="closeFind">{{ defaultT('common.close') }}</button>
          </div>
          <div class="panes" ref="body">
            <div v-if="finding" class="find-mirror" ref="findMirror" aria-hidden="true"></div>
            <textarea
              v-for="tab in tabs"
              :key="tab.id"
              :ref="
                (e) => (e ? editors.set(tab.id, e as HTMLTextAreaElement) : editors.delete(tab.id))
              "
              v-show="tab === active && view !== 'preview'"
              :style="{ width: view === 'split' ? width + '%' : '100%' }"
              :value="tab.text"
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
            <div v-if="view === 'split'" class="divider" @pointerdown.prevent="resize"></div>
            <DocumentPreview
              v-if="visible && active && !graphVisible && view !== 'edit'"
              ref="preview"
              :key="active.id"
              :text="active.text"
              :path="active.path"
              :assets="tree?.assets"
              @pointerdown.left="targetPreview"
              @focusin="targetPreview"
              @link="link"
            />
          </div>
          <footer v-if="active">
            {{ cursor }}　{{ defaultT('markdown.charCount', { count: active.text.length }) }}
            <span class="grow"></span>
            <span role="status" :title="defaultT('documents.browserOnly')">{{
              documentStatus
            }}</span>
          </footer>
        </div>
      </main>
    </div>
    <small v-if="indexing"
      >{{ defaultT('markdown.indexing')
      }}<button @click="stopIndex">{{ defaultT('common.cancel') }}</button></small
    >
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
.work,
.document,
main {
  display: flex;
  flex-direction: column;
  height: 100%;
  color: var(--text);
  font-size: 13px;
  min-width: 0;
  min-height: 0;
}
.work {
  container-type: inline-size;
}
header,
.tools,
nav,
.tabs,
footer,
.row {
  display: flex;
  align-items: center;
  gap: 4px;
}
header,
.tools {
  flex-wrap: wrap;
}
header,
.bar,
footer,
nav {
  padding: 6px 10px;
  border-bottom: 1px solid var(--meowv-os-divider);
}
.layout {
  display: flex;
  flex: 1;
  min-height: 0;
}
aside {
  width: 238px;
  display: flex;
  flex-direction: column;
  background: var(--meowv-os-tile);
  border-right: 1px solid var(--meowv-os-divider);
}
.scroll {
  overflow: auto;
  padding: 12px;
  min-height: 0;
}
main,
.document,
.panes {
  flex: 1;
  background: var(--surface);
  min-width: 0;
}
button,
select,
input[type='search'] {
  border-radius: var(--radius-control-compact);
  padding: 6px 9px;
}
button:hover:not(:disabled),
select:hover:not(:disabled) {
  background: var(--meowv-os-hover);
}
button:disabled {
  opacity: 0.4;
}
button[aria-pressed='true'],
.tabs > div[aria-current='true'] {
  background: var(--meowv-os-selected);
}
button.primary {
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
}
nav button {
  padding: 6px 5px;
  white-space: nowrap;
}
input[type='search'] {
  background: var(--meowv-os-input-bg);
  width: 100%;
}
.bar input[type='search'] {
  flex: 1;
  min-width: 72px;
}
.row,
.result {
  width: 100%;
  text-align: left;
  overflow-wrap: anywhere;
}
.result {
  display: grid;
  gap: 6px;
}
.tabs {
  overflow-x: auto;
  flex: none;
  background: var(--meowv-os-tile);
  border-bottom: 1px solid var(--meowv-os-divider);
}
.tabs > div {
  display: flex;
  align-items: center;
  white-space: nowrap;
}
.tabs button {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  gap: 14px;
  height: 100%;
  overflow: auto;
  padding: 24px;
}
.welcome h2 {
  font-size: var(--text-title-size);
  font-weight: 650;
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
  min-height: 0;
  display: flex;
  position: relative;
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
.panes textarea,
.find-mirror {
  outline: none;
  padding: 20px;
  line-height: 1.8;
  resize: none;
  user-select: text;
  font:
    14px/1.8 ui-monospace,
    monospace;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
.divider {
  cursor: col-resize;
  width: 5px;
  background: var(--meowv-os-input-bg);
  touch-action: none;
}
.divider:hover {
  background: var(--meowv-os-accent);
}
article {
  flex: 1;
  min-width: 0;
}
footer {
  border-top: 1px solid var(--border);
  font-size: 12px;
}
@container (max-width:760px) {
  aside {
    width: 190px;
  }
  nav {
    flex-wrap: wrap;
  }
  header button,
  header select {
    padding: 4px 6px;
  }
}
:is(button, select, input[type='search']):focus-visible:not(:disabled) {
  background-color: var(--meowv-os-focus);
}
button.primary:is(:hover, :focus-visible):not(:disabled) {
  background-color: color-mix(in srgb, var(--meowv-os-accent) 82%, var(--text));
}
</style>
