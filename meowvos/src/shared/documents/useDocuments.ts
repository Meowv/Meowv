import { inject, ref, shallowRef, shallowReactive, onBeforeUnmount, computed, watch } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { WindowFiles } from '@/contracts/files';
import { FileFailure, fileFailure, type FileSession } from '@/domain/file';
import { fileId } from '@/core/files/sessions';
import {
  documentStore,
  DocumentConflict,
  type DocumentInfo,
  type LocalDocument,
  type DocumentAssets,
} from '@/core/files/documentStore';
import { showToast } from '@/shared/composables/useToast';
import { defaultT } from '@/i18n';
import { documentSaveActions } from './fileActions';

export interface EditorProps {
  files: WindowFiles;
  visible: boolean;
}
export function warn(message: string) {
  showToast(message, { kind: 'warning' });
}
export function useDocuments<T>(
  props: EditorProps,
  app: string,
  extension: string,
  parse: (file: File) => Promise<T>,
  serialize: (content: T, info: DocumentInfo, ext: string) => Promise<Blob>,
  historyLimit = 0,
  codec?: DocumentAssets<T>,
  beforeSnapshot?: () => void,
) {
  const storage = inject(BOOT_RESULT_KEY, undefined)?.scopeStorage.value;
  const scope = storage?.keyOf('documents');
  const store = scope ? documentStore<T>(scope, app, codec) : null;
  const current = shallowRef<LocalDocument<T>>();
  const list = shallowRef<DocumentInfo[]>([]);
  const status = ref(''),
    busy = ref(false),
    failed = ref(false),
    sidebar = ref<boolean>();
  const sessions = shallowReactive(new Map<string, FileSession>());
  const saveActions = computed(() =>
    documentSaveActions(current.value ? sessions.get(current.value.id) : undefined),
  );
  const autoWrite = ref(false);
  const writable = computed(
    () => !!current.value && !!sessions.get(current.value.id)?.handle?.createWritable,
  );
  let diskTimer = 0;
  function scheduleWrite() {
    clearTimeout(diskTimer);
    if (!autoWrite.value || !writable.value || !alive) return;
    const content = current.value?.content;
    diskTimer = window.setTimeout(async () => {
      if (!alive || !autoWrite.value || content !== current.value?.content) return;
      if (busy.value) {
        scheduleWrite();
        return;
      }
      if (
        blocked.value ||
        !(await flush()) ||
        !alive ||
        content !== current.value?.content ||
        busy.value ||
        !autoWrite.value ||
        blocked.value
      )
        return;
      await save(false, true);
    }, 2000);
  }
  const shown = ref(!document.hidden);
  const visibility = () => {
    if (document.hidden) beforeSnapshot?.();
    shown.value = !document.hidden;
    if (!shown.value) void flush();
  };
  document.addEventListener('visibilitychange', visibility);
  const active = computed(() => props.visible && shown.value && !!current.value);
  // 编辑器只在切换文档或重新载入其他窗口的版本时重建，自动保存不重置撤销栈。
  const activation = ref(0);
  const blocked = ref(false);
  watch(
    () => props.visible,
    (visible) => {
      if (!visible) void flush();
    },
    { flush: 'sync' },
  );
  let alive = true,
    timer = 0,
    version = 0,
    dirty = false;
  let pending = Promise.resolve(true);
  const ready = refresh();
  async function refresh() {
    try {
      const rows = await store?.list();
      if (alive && rows) list.value = rows.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      warn(defaultT('documents.listError'));
    }
  }
  // 限制历史副本体积，避免大型附件多次复制耗尽浏览器空间。
  let lastSnapshotAttempt = 0;
  function snapshot(doc: LocalDocument<T>, manual: boolean) {
    const limit = historyLimit || 5;
    const now = Date.now();
    if (!manual && now - Math.max(lastSnapshotAttempt, doc.historyDates?.[0] ?? 0) < 60000)
      return doc;
    lastSnapshotAttempt = now;
    const points = [doc.content, ...(doc.history ?? [])].slice(0, limit);
    const dates = [now, ...(doc.historyDates ?? [])];
    let remaining = 12 * 1024 * 1024;
    let count = 0;
    for (const point of points) {
      remaining -= new Blob([JSON.stringify(point)]).size;
      if (remaining < 0) break;
      count++;
    }
    if (!count) {
      if (manual) warn(defaultT('documents.historyLarge'));
      return doc;
    }
    return { ...doc, history: points.slice(0, count), historyDates: dates.slice(0, count) };
  }
  function change(content: T) {
    const doc = current.value;
    if (!alive || !doc) return;
    current.value = { ...(content === doc.content ? doc : snapshot(doc, false)), content };
    version++;
    dirty = true;
    status.value = defaultT('documents.changed');
    clearTimeout(timer);
    timer = window.setTimeout(flush, 550);
    if (doc.content !== content) scheduleWrite();
  }
  function flush() {
    beforeSnapshot?.();
    clearTimeout(timer);
    pending = pending.then(async () => {
      const doc = current.value;
      if (!dirty || !doc) return true;
      const mark = version;
      try {
        if (!store) throw new Error();
        const info = await store.write(doc);
        if (current.value?.id !== doc.id) return true;
        current.value = { ...current.value, revision: info.revision, updatedAt: info.updatedAt };
        list.value = [info, ...list.value.filter((x) => x.id !== doc.id)];
        failed.value = false;
        if (version === mark) {
          dirty = false;
          status.value = defaultT('documents.saved');
        }
        return true;
      } catch (e) {
        failed.value = true;
        status.value =
          e instanceof DocumentConflict
            ? defaultT('documents.conflict')
            : defaultT('documents.saveError');
        return false;
      }
    });
    return pending;
  }
  async function settle() {
    beforeSnapshot?.();
    if (blocked.value) {
      warn(defaultT('documents.undoInvalid'));
      return false;
    }
    const saved = await flush();
    beforeSnapshot?.();
    if (!saved || dirty || blocked.value) {
      if (alive) warn(status.value);
      return false;
    }
    return alive;
  }
  function activate(doc: LocalDocument<T>, fresh = false) {
    autoWrite.value = false;
    clearTimeout(diskTimer);
    lastSnapshotAttempt = 0;
    current.value = doc;
    activation.value++;
    version++;
    dirty = fresh;
    failed.value = false;
    status.value = fresh ? defaultT('documents.savingBrowser') : defaultT('documents.saved');
    sidebar.value = false;
    if (fresh) void flush();
  }
  async function run(action: () => Promise<void>) {
    if (!alive || busy.value) return;
    busy.value = true;
    try {
      await ready;
      if (alive) await action();
    } catch {
      if (alive) warn(defaultT('documents.actionError'));
    } finally {
      busy.value = false;
    }
  }
  function create(content: T, title: string, session?: FileSession) {
    const now = Date.now(),
      id = fileId();
    if (session) sessions.set(id, session);
    activate(
      {
        id,
        createdAt: now,
        updatedAt: now,
        title: title.trim().slice(0, 120) || defaultT('common.untitled'),
        revision: '',
        content,
      },
      true,
    );
  }
  function add(content: T, title: string) {
    return run(async () => {
      if (await settle()) create(content, title);
    });
  }
  function select(info: DocumentInfo) {
    return run(async () => {
      if (!(await settle())) return;
      const mark = version;
      const doc = await store?.read(info.id);
      beforeSnapshot?.();
      if (!alive || mark !== version || blocked.value) return;
      if (doc && doc.id === current.value?.id && doc.revision === current.value.revision) {
        sidebar.value = false;
        return;
      }
      if (doc) {
        activate(doc);
        const { id, title, revision, createdAt, updatedAt } = doc;
        list.value = [
          { id, title, revision, createdAt, updatedAt },
          ...list.value.filter((item) => item.id !== id),
        ].sort((a, b) => b.updatedAt - a.updatedAt);
      } else if (alive) warn(defaultT('documents.removed'));
    });
  }
  function duplicate() {
    beforeSnapshot?.();
    const doc = current.value;
    if (!doc || blocked.value) return;
    return run(async () => {
      await flush();
      if (alive && !blocked.value && current.value?.id === doc.id)
        create(current.value.content, defaultT('documents.copyTitle', { title: doc.title }));
    });
  }
  function rename() {
    const doc = current.value;
    if (!doc) return;
    const name = prompt(defaultT('documents.name'), doc.title)?.trim();
    if (name) {
      current.value = { ...doc, title: name.slice(0, 120) };
      change(doc.content);
      void flush();
    }
  }
  function remove() {
    const doc = current.value;
    if (!doc || !confirm(defaultT('documents.deletePrompt', { title: doc.title }))) return;
    return run(async () => {
      if (!(await settle()) || !current.value) return;
      await store?.write(current.value, true);
      sessions.delete(doc.id);
      current.value = undefined;
      sidebar.value = undefined;
      await refresh();
    });
  }
  function checkpoint() {
    const doc = current.value;
    if (!doc || blocked.value) return;
    current.value = snapshot(doc, true);
    if (current.value === doc) return;
    change(doc.content);
    void flush();
  }
  const saved = new WeakMap<File, string>();
  async function bindResult(file: File, handle: FileSystemFileHandle, id: string) {
    saved.set(file, id);
    await props.files.open({ file, handle, source: 'app' });
  }
  const stop = props.files.receive(async (session) => {
    const id = saved.get(session.file);
    if (id) {
      saved.delete(session.file);
      sessions.set(id, session);
      return;
    }
    if (busy.value) throw new FileFailure('cancelled');
    busy.value = true;
    try {
      await ready;
      const content = await parse(session.file);
      if (!alive || session.signal.aborted || !(await settle())) throw new FileFailure('cancelled');
      create(content, session.file.name.replace(/(?:\.mermaid\.json|\.[^.]+)$/i, ''), session);
    } catch (e) {
      if (e instanceof FileFailure) throw e;
      throw new FileFailure('unsupported');
    } finally {
      busy.value = false;
    }
  });
  async function save(as = false, automatic = false) {
    beforeSnapshot?.();
    const doc = current.value;
    if (!doc || busy.value || blocked.value || (automatic && !writable.value)) return;
    clearTimeout(diskTimer);
    busy.value = true;
    try {
      const session = sessions.get(doc.id);
      const serializeFor = (name: string) =>
        serialize(doc.content, doc, name.toLowerCase().split('.').at(-1)!);
      const result =
        as || !session
          ? await props.files.saveAs(serializeFor, doc.title + '.' + extension)
          : automatic
            ? await props.files.save(session, serializeFor, 'automatic')
            : await props.files.save(session, serializeFor);
      if (!alive) return;
      if (result.status === 'download') {
        showToast(defaultT('documents.copyDownloadStarted'));
        return;
      }
      const savedAs = as || !session || result.handle !== session.handle;
      if (savedAs) {
        autoWrite.value = false;
        // 使用新的文件中心会话后，后续保存才可写回新文件。
        try {
          await bindResult(result.file, result.handle, doc.id);
        } catch {
          sessions.delete(doc.id);
          if (alive) warn(defaultT('files.savedUnbound'));
          return;
        }
      }
      if (!alive) return;
      if (automatic) {
        if (current.value?.content === doc.content)
          status.value = defaultT('documents.fileSaved', { name: result.file.name });
        return;
      }
      showToast(
        defaultT(savedAs ? 'documents.newFileSaved' : 'documents.fileSaved', {
          name: result.file.name,
        }),
      );
      await flush();
    } catch (e) {
      if (automatic) autoWrite.value = false;
      const code = fileFailure(e).code;
      if (alive && code !== 'cancelled' && code !== 'scope') warn(defaultT('files.' + code));
    } finally {
      busy.value = false;
    }
  }
  function keys(e: KeyboardEvent) {
    if (!props.visible || e.isComposing || e.keyCode === 229) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      void save(e.shiftKey);
    }
  }
  props.files.canClose = async () => {
    beforeSnapshot?.();
    if (busy.value) return false;
    if (blocked.value) return confirm(defaultT('documents.discardInvalid'));
    return (await settle()) || confirm(defaultT('documents.discard'));
  };
  window.addEventListener('pagehide', flush);
  onBeforeUnmount(() => {
    beforeSnapshot?.();
    alive = false;
    clearTimeout(diskTimer);
    document.removeEventListener('visibilitychange', visibility);
    stop();
    delete props.files.canClose;
    window.removeEventListener('pagehide', flush);
    void flush();
    sessions.clear();
  });
  return {
    current,
    activation,
    blocked,
    list,
    sidebar,
    status,
    failed,
    busy,
    active,
    scope,
    add,
    select,
    duplicate,
    rename,
    remove,
    change,
    save,
    saveActions,
    autoWrite,
    writable,
    keys,
    checkpoint,
    flush,
  };
}
