import { readText } from '@/core/files/text';
import { defaultT } from '@/i18n';
import { workspaceDb } from '@/core/files/localData';
import { shallowRef, onBeforeUnmount, computed, ref, watch } from 'vue';
import { withIndexedDbStore } from '@/core/storage/indexedDbStore';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { showToast } from '@/shared/composables/useToast';
import { scanWorkspace, openDirectory, ensurePermission } from './file-system';
import type { WorkspaceScanResult, WorkspaceFileNode } from '../types/workspace';
import { createSearchController, type SearchDocument, type MarkdownSearchResult } from './search';
import { parseFrontMatter } from './markdown';

export function useWorkspace(storage?: ScopedStorage | null) {
  const tree = shallowRef<WorkspaceScanResult>(),
    history = shallowRef<FileSystemDirectoryHandle[]>([]);
  const key = storage?.keyOf('markdown-history');
  let controller = new AbortController(),
    search = createSearchController();
  const edits = new Map<string, SearchDocument>();
  const documents = shallowRef<SearchDocument[]>([]),
    results = shallowRef<MarkdownSearchResult[]>([]);
  const query = ref(''),
    indexing = ref(false);
  const warn = () => showToast(defaultT('markdown.historyError'), { kind: 'warning' });
  let historyVersion = 0;
  if (key)
    void withIndexedDbStore<FileSystemDirectoryHandle[]>(
      workspaceDb,
      'directories',
      'readonly',
      (s) => s.get(key),
    )
      .then((items) => {
        if (!historyVersion && Array.isArray(items))
          history.value = items
            .filter((item) => item?.kind === 'directory' && typeof item.isSameEntry === 'function')
            .slice(0, 9);
      })
      .catch(warn);
  async function remember(handle: FileSystemDirectoryHandle, remove = false) {
    const version = ++historyVersion;
    const rest = [];
    for (const item of history.value) {
      if (item !== handle && !(await item.isSameEntry(handle).catch(() => false))) rest.push(item);
    }
    if (version !== historyVersion) return;
    history.value = (remove ? rest : [handle, ...rest]).slice(0, 9);
    if (key)
      await withIndexedDbStore(workspaceDb, 'directories', 'readwrite', (s) =>
        s.put(history.value, key),
      ).catch(warn);
  }
  function stop() {
    edits.clear();
    controller.abort();
    controller = new AbortController();
    indexing.value = false;
  }
  onBeforeUnmount(() => {
    historyVersion++;
    stop();
    controller.abort();
    search.dispose();
  });
  async function load(existing?: FileSystemDirectoryHandle) {
    const before = controller.signal;
    const dir = existing ?? (await openDirectory());
    if (before.aborted) return false;
    await ensurePermission(dir, 'read');
    if (before.aborted) return false;
    stop();
    const { signal } = controller;
    indexing.value = true;
    try {
      const next = await scanWorkspace(dir, {
        includeImagesInTree: true,
        includeOtherFiles: true,
        signal,
      });
      if (signal.aborted) return false;
      edits.clear();
      search.dispose();
      search = createSearchController();
      tree.value = next;
      documents.value = [];
      results.value = [];
      void remember(dir);
      void index(next.documents, signal);
      return true;
    } catch (e) {
      if (!signal.aborted) {
        indexing.value = false;
        throw e;
      }
      return false;
    }
  }
  async function index(nodes: WorkspaceFileNode[], signal: AbortSignal) {
    try {
      const docs: SearchDocument[] = [];
      let bytes = 0;
      for (const node of nodes) {
        if (signal.aborted) return;
        const f = await node.handle.getFile().catch(() => null);
        if (!f || f.size > 2 * 1024 ** 2) continue;
        bytes += f.size;
        if (bytes > 32 * 1024 ** 2) {
          showToast(defaultT('markdown.indexLimit'), { kind: 'warning' });
          break;
        }
        const result = await readText(f, true).catch(() => null);
        if (!result) continue;
        const content = result.text;
        if (signal.aborted) return;
        docs.push(describe(node.path, content));
        if (docs.length % 12 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (signal.aborted) return;
      // 扫描可能先读到旧正文。先合并扫描期间写回的版本，再把后续更新排在 replace 后。
      const byPath = new Map(docs.map((doc) => [doc.path, doc]));
      for (const [path, doc] of edits) byPath.set(path, doc);
      edits.clear();
      documents.value = [...byPath.values()];
      await search.replaceAll(documents.value);
    } catch {
      if (!signal.aborted) showToast(defaultT('markdown.indexError'), { kind: 'warning' });
    } finally {
      if (!signal.aborted) {
        indexing.value = false;
        edits.clear();
      }
    }
  }
  function describe(path: string, content: string) {
    const meta = parseFrontMatter(content).attributes;
    const tags = Array.isArray(meta.tags)
      ? meta.tags.filter((x): x is string => typeof x === 'string')
      : typeof meta.tags === 'string'
        ? [meta.tags]
        : [];
    const title = typeof meta.title === 'string' ? meta.title : path.split('/').at(-1)!;
    return { title, path, content, tags };
  }
  async function update(path: string, content: string) {
    if (!tree.value?.documents.some((node) => node.path === path)) return;
    const doc = describe(path, content);
    if (indexing.value) edits.set(path, doc);
    documents.value = [...documents.value.filter((item) => item.path !== path), doc];
    await search.upsert(doc).catch(() => {});
  }
  const tags = computed(() => [...new Set(documents.value.flatMap((doc) => doc.tags))].sort());
  watch([query, documents], ([value], _, cleanup) => {
    let alive = true;
    const timer = setTimeout(async () => {
      const list = value.trim() ? await search.search(value).catch(() => []) : [];
      if (alive) results.value = list;
    }, 150);
    cleanup(() => {
      alive = false;
      clearTimeout(timer);
    });
  });
  return { load, stop, tree, history, remember, indexing, documents, query, results, tags, update };
}
