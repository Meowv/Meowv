<script setup lang="ts">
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
import ContextMenu from '@/shared/ui/ContextMenu.vue';
import DocumentPreview from './DocumentPreview.vue';
import { useWorkspace } from './services/workspace';
import { useDocuments, report, type Tab } from './services/documents';
import { buildKnowledgeGraph, resolveWikiLink } from './services/knowledge';
import {
  formatMarkdownImageReference,
  resolveRelativeAssetPath,
  renderMarkdown,
} from './services/markdown';
import * as fs from './services/file-system';
import type { WorkspaceNode, WorkspaceDirectoryNode, WorkspaceFileNode } from './types/workspace';
import type { ExportExtension } from './services/export';
const GraphPanel = defineAsyncComponent(() => import('./GraphPanel.vue'));
const props = defineProps<{ files: WindowFiles; visible: boolean }>();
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
const { active, tabs, create, close, save, reload, change, openFile, drafts, dirty } = useDocuments(
  props.files,
  storage,
  update,
);
const tabBar = ref<HTMLElement>(),
  body = ref<HTMLElement>(),
  search = ref<HTMLInputElement>(),
  attachment = ref<HTMLInputElement>();
const editors = new Map<string, HTMLTextAreaElement>();
const modes = ['编辑', '分栏', '预览'] as const;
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
const mode = ref<(typeof modes)[number]>('分栏'),
  width = ref(48),
  panel = ref('文件'),
  side = ref(false),
  find = ref(''),
  finding = ref(false),
  tag = ref(''),
  category = ref('');
const view = computed(() => (narrow.value && mode.value === '分栏' ? '编辑' : mode.value));
const graphVisible = computed(() => side.value && panel.value === '图谱');
const types = {
  markdown: '文档',
  image: '图片',
  audio: '音频',
  video: '视频',
  text: '文本',
  pdf: 'PDF',
  book: '书籍',
  draw: '白板',
  mind: '思维导图',
  office: '办公文件',
  sqlite: '数据库',
  other: '其他',
};
const panels = ['文件', '搜索', '标签', '资源', '图谱'];
const formats: ExportExtension[] = ['md', 'html', 'pdf', 'png', 'docx'];
const expanded = ref(new Set<string>());
const menu = shallowRef<{ node: WorkspaceNode; x: number; y: number }>();
const available = fs.isFileSystemAccessSupported();
const cursor = ref('1 : 1');

function forgetDraft(id: string) {
  if (!confirm('删除这份本地草稿？不会删除原文件。')) return;
  void storage
    ?.remove('markdown-draft:' + id)
    .then(() => {
      drafts.value = drafts.value.filter((d) => d.id !== id);
    })
    .catch(() => showToast('无法删除草稿。'));
}
const graph = computed(() =>
  buildKnowledgeGraph(documents.value.slice(0, 400), { includeTags: true }),
);
let alive = true;
const lifetime = new AbortController();
onBeforeUnmount(() => {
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
  if (name === '搜索') void nextTick(() => search.value?.focus());
}
function track(t: Tab) {
  const input = editors.get(t.id);
  if (!input || active.value !== t) return;
  const lines = input.value.slice(0, input.selectionStart).split('\n');
  cursor.value = lines.length + ' : ' + (lines.at(-1)!.length + 1);
}
watch(active, async (t) => {
  finding.value = false;
  await nextTick();
  if (!t) return;
  track(t);
  editors.get(t.id)?.focus();
  tabBar.value
    ?.querySelector('[aria-current=true]')
    ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
});
async function folder(handle?: FileSystemDirectoryHandle) {
  if (modifying.value || tabs.some((t) => t.saving)) return;
  if (dirty.value && !confirm('切换工作区？未保存文档会保留为独立标签和本地草稿。')) return;
  try {
    menu.value = undefined;
    if (await load(handle)) {
      for (const tab of tabs) tab.path = undefined;
      expanded.value.clear();
      choosePanel('文件');
      active.value = undefined;
    }
  } catch (e) {
    report(e);
  }
}
function locate(path: string) {
  const node = tree.value?.files.find((n) => n.path === path);
  if (node) void open(node);
  else showToast('没有找到对应文档。');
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
        { id: 'new', label: '新建文档' },
        { id: 'folder', label: '新建文件夹' },
      ]
    : []),
  { id: 'rename', label: '重命名' },
  { id: 'move', label: '移动到…' },
  { id: 'delete', label: '删除', danger: true },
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
      const name = prompt(id === 'new' ? '文档名称' : '文件夹名称');
      if (!name) return;
      if (id === 'new') await fs.createMarkdownFile(node.handle, name);
      else await fs.createDirectory(node.handle, name);
      expanded.value.add(node.path);
    } else {
      if (related.length) {
        showToast('请先关闭相关文档标签，再修改磁盘文件。');
        return;
      }
      if (id === 'delete') {
        if (!confirm('从磁盘删除“' + node.name + '”？仅支持文件或空文件夹，无法撤销。')) return;
        await fs.deleteEntry(parent, node.name, { recursive: false });
      } else if (id === 'rename') {
        const name = prompt('新名称', node.name);
        if (!name || name === node.name) return;
        await fs.renameEntry(parent, node.name, name, lifetime.signal);
      } else if (id === 'move') {
        const to = prompt('目标文件夹相对路径，留空表示根目录');
        if (to === null) return;
        const dest = await fs.getDirectoryHandleByRelativePath(root.handle, to);
        if (!alive || root !== tree.value?.root) return;
        if (!dest) {
          showToast('未找到目标文件夹。');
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
function insert(start: string, end = '') {
  const tab = active.value;
  if (!tab) return;
  if (view.value === '预览') {
    mode.value = '编辑';
    void nextTick(() => {
      if (tab === active.value) insert(start, end);
    });
    return;
  }
  const input = editors.get(tab.id);
  if (!input) return;
  const a = input.selectionStart,
    b = input.selectionEnd;
  input.focus();
  const text = start + tab.text.slice(a, b) + end;
  if (!document.execCommand?.('insertText', false, text)) {
    input.setRangeText(text, a, b, 'end');
    change(tab, input.value);
  }
  input.setSelectionRange(a + start.length, b + start.length);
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
  if (!input || !file || !tab?.path || !root || modifying.value) return;
  input.value = '';
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type) || file.size > 12 * 1024 ** 2) {
    showToast('请选择 12 MB 内的 PNG、JPEG、GIF 或 WebP 图片。');
    return;
  }
  try {
    const parent = await fs.getDirectoryHandleByRelativePath(
      root.handle,
      tab.path.split('/').slice(0, -1).join('/'),
    );
    if (!parent || !alive || tab !== active.value || root !== tree.value?.root) return;
    await fs.createFile(parent, file.name, file);
    if (!alive || tab !== active.value || root !== tree.value?.root) return;
    insert(formatMarkdownImageReference(file.name, file.name));
    await load(root.handle);
  } catch (e) {
    report(e);
  }
}
function findNext() {
  const tab = active.value;
  if (!tab || !find.value) return;
  const input = editors.get(tab.id);
  if (!input) return;
  const text = tab.text.toLowerCase(),
    term = find.value.toLowerCase();
  let pos = text.indexOf(term, input.selectionEnd);
  if (pos < 0) pos = text.indexOf(term);
  if (pos < 0) {
    showToast('未找到匹配内容');
    return;
  }
  input.focus();
  input.setSelectionRange(pos, pos + term.length);
  track(tab);
  input.scrollTop = Math.max(
    0,
    (tab.text.slice(0, pos).split('\n').length - 4) *
      parseFloat(getComputedStyle(input).lineHeight),
  );
}
const findBox = ref<HTMLInputElement>();
function keys(e: KeyboardEvent) {
  if (!props.visible || e.isComposing) return;
  if (e.key === 'Escape' && finding.value) {
    e.preventDefault();
    finding.value = false;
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
    if (e.shiftKey) choosePanel('搜索');
    else if (active.value) {
      finding.value = true;
      if (mode.value === '预览') mode.value = '编辑';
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
    const { extractRelativeImagePaths } = await import('./services/markdown');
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
    showToast(artifact.warnings.length ? '已发起下载，部分资源未能导出。' : '已发起下载。');
  } catch {
    if (alive) showToast('导出失败，请检查内容或更换格式。', { kind: 'warning' });
  } finally {
    for (const url of urls.keys()) URL.revokeObjectURL(url);
  }
}
</script>
<template>
  <section class="work" @keydown="keys" @dragover="files.drop" @drop="files.drop">
    <header>
      <button title="侧边栏" aria-label="侧边栏" @click="side = !side">
        <UiIcon name="layout-sidebar" :size="18" />
      </button>
      <button @click="create()">＋ 新建</button><button @click="files.pick()">打开文件</button>
      <button v-if="available" @click="folder()">打开文件夹</button>
      <button @click="files.recent()">最近文件</button>
      <span class="grow"></span>
      <template v-if="active">
        <button :disabled="active.saving" @click="save(active)">保存</button>
        <button :disabled="active.saving" @click="save(active, true)">另存为</button>
        <button v-if="active.session?.handle" @click="reload(active)">重载</button>
        <select aria-label="导出" value="" @change="exportDoc">
          <option value="">导出</option>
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
            {{ p }}
          </button>
        </nav>
        <div class="scroll">
          <template v-if="panel === '文件'">
            <template v-if="tree">
              <b>{{ tree.root.name }}</b>
              <div class="tools">
                <button @click="modify('new', tree.root)">＋文档</button
                ><button @click="modify('folder', tree.root)">＋目录</button
                ><button :disabled="modifying" @click="load(tree.root.handle).catch(report)">
                  刷新
                </button>
              </div>
              <select v-model="category" aria-label="文件类型">
                <option value="">全部类型</option>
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
                @contextmenu.prevent.stop="menu = { x: $event.clientX, y: $event.clientY, node }"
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
              <small>已跳过隐藏项、依赖目录和构建缓存。</small>
            </template>
            <button v-else-if="available" @click="folder()">打开文件夹…</button>
          </template>
          <template v-if="panel === '搜索'"
            ><input type="search" ref="search" placeholder="搜索工作区" v-model="query" />
            <button class="result" v-for="r in results" :key="r.path" @click="locate(r.path)">
              <b>{{ r.title }}</b><small>{{ r.snippet }}</small>
            </button></template
          >
          <template v-if="panel === '标签'"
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
          <template v-if="panel === '资源'"
            ><button
              v-for="asset in tree?.assets"
              :key="asset.path"
              :disabled="!active?.path"
              class="row"
              title="插入图片"
              @click="insertAsset(asset)"
            >
              {{ asset.path }}
            </button></template
          >
          <small v-if="panel !== '文件' && !tree">请先打开工作区文件夹。</small>
        </div>
      </aside>
      <main ref="main">
        <div class="tabs" ref="tabBar" v-if="tabs.length">
          <div v-for="tab in tabs" :key="tab.id" :aria-current="active === tab">
            <button
              @click="
                active = tab;
                if (panel === '图谱') panel = '文件';
              "
              :title="tab.path ?? tab.name"
            >
              {{ tab.dirty ? '● ' : '' }}{{ tab.name }}</button
            ><button :aria-label="'关闭 ' + tab.name" @click="close(tab)">×</button>
          </div>
        </div>
        <GraphPanel
          v-if="graphVisible"
          :knowledge-graph="graph"
          :active-path="active?.path"
          :open-document="
            (p) => {
              locate(p);
              panel = '文件';
            }
          "
        />
        <div v-else-if="!active" class="welcome">
          <AppIcon name="markdown" size="74px" />
          <h2>{{ tree?.root.name ?? 'Markdown 工作区' }}</h2>
          <p>{{ tree ? '从左侧选择文件，或新建一篇文档。' : '编辑本地文档，实时预览排版。' }}</p>
          <div class="tools">
            <button class="primary" @click="create()">新建文档</button
            ><button @click="files.pick()">打开文件…</button
            ><button v-if="available" @click="folder()">打开文件夹…</button>
          </div>
          <small v-if="!available">当前浏览器支持单文件编辑与下载，不支持目录管理。</small>
          <div v-for="(h, index) in history" :key="index">
            <button @click="folder(h)">最近工作区 · {{ h.name }}</button
            ><button title="移除记录" @click="remember(h, true)">×</button>
          </div>
          <div v-for="draft in drafts" :key="draft.id">
            <button @click="create(draft)">恢复草稿 · {{ draft.name }}</button
            ><button title="删除草稿" @click="forgetDraft(draft.id)">×</button>
          </div>
        </div>
        <div v-if="tabs.length" v-show="active && !graphVisible" class="document">
          <div v-if="active" class="tools bar">
            <button title="标题" @click="insert('## ')">H₂</button
            ><button title="粗体" @click="insert('**', '**')"><b>B</b></button
            ><button title="斜体" @click="insert('*', '*')"><i>I</i></button
            ><button @click="insert('[', '](https://)')">链接</button>
            <button v-if="active.path" @click="attachment?.click()">插入图片</button
            ><input
              hidden
              ref="attachment"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              @change="attach"
            />
            <span class="grow"></span
            ><button
              v-for="m in modes"
              v-show="!narrow || m !== '分栏'"
              :key="m"
              :aria-pressed="m === view"
              @click="mode = m"
            >
              {{ m }}
            </button>
          </div>
          <div v-if="finding" class="tools bar">
            <input
              ref="findBox"
              type="search"
              v-model="find"
              placeholder="查找文档"
              @keydown.enter.prevent="findNext"
            /><button @click="findNext">下一个</button
            ><button @click="finding = false">关闭</button>
          </div>
          <div class="panes" ref="body">
            <textarea
              v-for="tab in tabs"
              :key="tab.id"
              :ref="
                (e) => (e ? editors.set(tab.id, e as HTMLTextAreaElement) : editors.delete(tab.id))
              "
              v-show="tab === active && view !== '预览'"
              :style="{ width: view === '分栏' ? width + '%' : '100%' }"
              :value="tab.text"
              :aria-label="tab.name"
              spellcheck="false"
              @input="
                change(tab, ($event.target as HTMLTextAreaElement).value);
                track(tab);
              "
              @keyup="track(tab)"
              @click="track(tab)"
            ></textarea>
            <div v-if="view === '分栏'" class="divider" @pointerdown="resize"></div>
            <DocumentPreview
              v-if="active && !graphVisible && view !== '编辑'"
              :key="active.id"
              :text="active.text"
              :path="active.path"
              :assets="tree?.assets"
              @link="link"
            />
          </div>
          <footer v-if="active">
            {{ cursor }}　{{ active.text.length }} 字符<span class="grow"></span
            >{{
              active.saving
                ? '正在保存'
                : active.dirty
                  ? '未写回原文件'
                  : active.session
                    ? '已载入'
                    : '未命名'
            }}
          </footer>
        </div>
      </main>
    </div>
    <small v-if="indexing">正在索引工作区…<button @click="stopIndex">取消</button></small>
    <ContextMenu
      v-if="menu"
      :entries="actions"
      :x="menu.x"
      :y="menu.y"
      @close="menu = undefined"
      @select="modify"
    />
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
  border-radius: 7px;
  padding: 6px 9px;
}
button:hover,
select:hover {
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
  width: 55%;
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
  border-bottom: 1px solid var(--border);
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
  font-size: 20px;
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
}
.panes textarea {
  outline: none;
  padding: 20px;
  line-height: 1.8;
  resize: none;
  user-select: text;
  font:
    14px/1.8 ui-monospace,
    monospace;
  white-space: pre-wrap;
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
</style>
