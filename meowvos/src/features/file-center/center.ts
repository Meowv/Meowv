import { prepare, type RegisteredHandler } from './handlers';
export type { RegisteredHandler } from './handlers';
import { PREVIEW_BATCH_LIMIT } from '@/domain/file';
import { onScopeDispose, shallowRef, watch } from 'vue';
import type { Translate } from '@/i18n';
import type {
  FileActions,
  PreviewSource,
  RecentFileActions,
  RecentFileChange,
  RecentFileOpenResult,
  WindowFiles,
} from '@/contracts/files';
import type { WindowGateway, WindowViewSource } from '@/contracts/windows';

import type { ScopedStorage } from '@/core/storage/scopedStorage';
import { FileFailure, fileFailure, type LocalFile, type FileSession } from '@/domain/file';
import { FileInbox, fileId } from '@/core/files/sessions';
import { pickFiles, readHandle, readDrop, type FileSelection } from '@/core/files/browser';
import { RecentFiles, sameRecentEntry, type RecentEntry } from '@/core/files/recent';
import { showToast } from '@/shared/composables/useToast';

interface OpenBatch {
  id: string;
  previews: number;
  dispatchedPreview: boolean;
}
interface OpenRequest {
  order?: number;

  signal?: AbortSignal;
  recentId?: string;
  isCurrent?: () => boolean;
  batch?: OpenBatch;
}

interface Options {
  preview?: RegisteredHandler;
  storage: ScopedStorage | null;
  windows: WindowGateway;
  instances: () => readonly WindowViewSource[];
  interactive: () => boolean;
  t: Translate;
}

export function useFileCenter({ preview, storage, windows, instances, interactive, t }: Options) {
  const previewSources = new WeakMap<Readonly<FileSession>, PreviewSource>();
  let activePreviewBatch: string | undefined;
  let requestOrder = 0;
  let previewGeneration = 0;
  const scopeKey = storage?.keyOf('files') ?? fileId();
  const history = new RecentFiles(scopeKey);
  const historyRevision = shallowRef(0);
  async function remember(input: LocalFile, appId: string, recentId?: string) {
    try {
      await history.remember(input, appId, recentId);
      historyRevision.value++;
    } catch {
      warn('files.storage');
    }
  }
  const scope = new AbortController();
  const ports = new Map<WindowViewSource, { inbox: FileInbox; files: WindowFiles }>();
  const enabled = () => !scope.signal.aborted && interactive();
  const warn = (key: string) => {
    if (enabled()) showToast(t(key), { kind: 'warning' });
  };
  function dispose() {
    scope.abort();

    for (const { inbox } of ports.values()) inbox.dispose('scope');
    ports.clear();
  }
  onScopeDispose(dispose);
  watch(
    () => [...instances()],
    (live) => {
      for (const [instance, { inbox }] of ports) {
        if (!live.includes(instance)) {
          inbox.dispose();
          ports.delete(instance);
        }
      }
    },
    { flush: 'sync' },
  );
  function check(signal = scope.signal) {
    if (scope.signal.aborted || signal.aborted) throw new FileFailure('scope');
    if (!enabled()) throw new FileFailure('cancelled');
  }
  function connect(instance: WindowViewSource) {
    const existing = ports.get(instance);
    if (existing) return existing;
    if (
      !preview ||
      preview.windowId !== (instance.featureId ?? instance.id) ||
      !instances().includes(instance) ||
      scope.signal.aborted
    )
      return;
    const { appId } = preview;
    const inbox = new FileInbox({ scopeKey, appId, instanceId: instance.id });
    const { signal } = inbox;
    const files: WindowFiles = {
      pick: () => pick({ signal }),
      drop: (event) => drop(event, { signal }),
      recentFiles: recentActions(signal),
      receive(receiver) {
        return inbox.receive((session) => {
          const source = previewSources.get(session);
          if (!source) throw new FileFailure('permission');
          receiver(source);
        });
      },
    };
    const port = { files, inbox };
    ports.set(instance, port);
    return port;
  }

  async function open(selection: LocalFile | Promise<LocalFile | undefined>, request: OpenRequest) {
    const generation = request.order ?? ++requestOrder;
    const input = await selection;
    if (!input) return;
    const { signal = scope.signal, recentId, isCurrent, batch } = request;
    checkContext(signal, isCurrent);
    if (!preview) throw new FileFailure('load');
    const handler = preview;
    if (batch && batch.previews >= PREVIEW_BATCH_LIMIT) throw new FileFailure('previewLimit');
    const { windowId: id } = handler;
    if (generation < previewGeneration) throw new FileFailure('cancelled');
    previewGeneration = generation;
    const previousWindow = instances().find((instance) => instance.id === id);
    await prepare(handler, signal);
    if (
      generation !== previewGeneration ||
      (previousWindow && !instances().includes(previousWindow))
    )
      throw new FileFailure('cancelled');
    checkContext(signal, isCurrent);
    const existing = instances().find((instance) => instance.id === id);
    if (existing && (existing.featureId ?? existing.id) !== id) throw new FileFailure('load');
    if (batch?.dispatchedPreview) {
      if (!existing || activePreviewBatch !== batch.id) throw new FileFailure('cancelled');
    } else {
      if (!windows.openFeature?.(id)) throw new FileFailure('load');
      activePreviewBatch = batch?.id;
    }
    const instance = instances().find((item) => item.id === id);
    const port = instance && connect(instance);
    if (!port || port.inbox.target.appId !== handler.appId) throw new FileFailure('load');
    if (batch) {
      batch.dispatchedPreview = true;
      batch.previews++;
    }
    // 即使输入含原句柄，预览收件人只能看明示的一次性只读对象。
    await port.inbox.send({ file: input.file, source: input.source }, (session) => {
      let ready = false;
      previewSources.set(
        session,
        Object.freeze({
          id: session.id,
          file: input.file,
          signal: session.signal,
          batchKey: batch?.id,
          markReady() {
            if (ready || !storage || scope.signal.aborted || session.signal.aborted) return;
            ready = true;
            void remember(input, handler.appId, recentId);
          },
        }),
      );
    });
  }

  async function batch(selection: Promise<FileSelection>, request: OpenRequest) {
    const signal = request.signal ?? scope.signal;
    const order = ++requestOrder;
    const failures: FileFailure[] = [];
    let total = 0;
    try {
      const items = await selection;
      total = items.length;
      const batch: OpenBatch | undefined =
        total > 1 ? { id: fileId(), previews: 0, dispatchedPreview: false } : undefined;
      for (const item of items) {
        if (!enabled() || signal.aborted) return;
        try {
          if (item instanceof FileFailure) throw item;
          await open(item, { ...request, signal, batch, order });
        } catch (reason) {
          const failure = fileFailure(reason);
          if (failure.code !== 'cancelled' && failure.code !== 'scope') failures.push(failure);
        }
      }
    } catch (reason) {
      failures.push(fileFailure(reason));
    }
    if (enabled() && failures.length) {
      if (total === 1 && failures[0]?.presented) return;
      const codes = new Set(failures.map((failure) => failure.code));
      const message = [...codes].map((code) => t('files.' + code)).join(' ');
      showToast(
        failures.length === 1 ? message : t('files.failed', { count: failures.length, message }),
        { kind: 'warning' },
      );
    }
  }
  async function pick(request: OpenRequest = {}) {
    const signal = request.signal ?? scope.signal;
    if (enabled() && !signal.aborted) await batch(pickFiles(true, signal), request);
  }
  function drop(event: DragEvent, request: OpenRequest = {}) {
    const signal = request.signal ?? scope.signal;
    if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
    if (
      !request.signal &&
      event.target instanceof Element &&
      event.target.closest(
        '[data-window-host],[data-system-menu-bar],[data-meowv-os-modal],[role="menu"],[data-file-dropzone]',
      )
    )
      return;
    event.preventDefault();
    const allowed = enabled() && !signal.aborted;
    if (event.type === 'dragover') event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
    if (event.type === 'drop' && allowed) void batch(readDrop(event.dataTransfer), request);
  }

  function checkContext(signal: AbortSignal, isCurrent?: () => boolean) {
    check(signal);
    if (isCurrent && !isCurrent()) throw new FileFailure('cancelled');
  }
  function recentActions(signal = scope.signal): RecentFileActions {
    // 保留当前完整可操作列表和各条记录的版本。
    let known: Map<string, RecentEntry> | undefined;
    let listVersion = 0;
    async function read() {
      try {
        return storage ? await history.list() : [];
      } catch (error) {
        warn('files.storage');
        throw error;
      }
    }
    async function list() {
      check(signal);
      const version = ++listVersion;
      const rows = await read();
      check(signal);
      if (version === listVersion) known = new Map(rows.map((row) => [row.id, row]));
      return rows.map(({ id, name, appId, lastOpenedAt, size, handle }) => ({
        id,
        name,
        appId,
        lastOpenedAt,
        size,
        canReopen: !!handle,
      }));
    }
    async function openRecent(
      id: string,
      isCurrent?: () => boolean,
    ): Promise<RecentFileOpenResult> {
      try {
        checkContext(signal, isCurrent);
        const order = ++requestOrder;
        const row = known?.get(id);
        if (!row) return 'cancelled';
        if (!row.handle) {
          warn('files.reselectRequired');
          return 'reselect';
        }

        let file: File;
        try {
          // 在真实用户点击的同步链先开始，保留浏览器对句柄授权的用户激活。
          file = await readHandle(row.handle, signal);
        } catch (reason) {
          checkContext(signal, isCurrent);
          const { code } = fileFailure(reason);
          if (code === 'permission' || code === 'missing') {
            await history.discardHandle(row, () => checkContext(signal, isCurrent)).catch(() => {});
            historyRevision.value++;
            checkContext(signal, isCurrent);
            warn('files.' + code);
            return 'reselect';
          }
          if (code === 'read') {
            warn('files.reselectRequired');
            return 'reselect';
          }
          throw reason;
        }

        const latest = await read().catch(() => undefined);
        checkContext(signal, isCurrent);
        if (!latest) return 'failed';
        if (!latest.some((entry) => sameRecentEntry(entry, row))) return 'cancelled';
        // 只有读出原授权句柄才沿用原条目 ID；重新选择始终走普通“打开文件”。
        await open(
          { file, handle: row.handle, source: 'recent' },
          {
            order,

            signal,
            recentId: id,
            isCurrent,
          },
        );
        return 'opened';
      } catch (reason) {
        const { code, presented } = fileFailure(reason);
        if (code === 'cancelled' || code === 'scope') return 'cancelled';
        if (!presented) warn('files.' + code);
        return 'failed';
      }
    }
    async function forget(id?: string, isCurrent?: () => boolean): Promise<RecentFileChange> {
      const ensure = () => checkContext(signal, isCurrent);
      ensure();
      if (!storage) return { count: 0, undo: async () => 0 };
      // 清除时读取当前完整作用域。事务只删除这一刻读到的版本，之后打开的文件保留。
      const snapshot =
        id === undefined || !known ? new Map((await read()).map((row) => [row.id, row])) : known;
      ensure();
      let removed: RecentEntry[];
      try {
        removed = await history.remove((row) => {
          const expected = snapshot.get(row.id);
          return (
            (id === undefined || id === row.id) && !!expected && sameRecentEntry(expected, row)
          );
        }, ensure);
      } catch (error) {
        if (isStorageError(error)) warn('files.storage');
        throw error;
      }
      if (removed.length) historyRevision.value++;
      let restored = false;
      let pending: Promise<number> | undefined;
      return {
        count: removed.length,
        undo() {
          if (restored || removed.length === 0) return Promise.resolve(0);
          // 撤销绑定原账号，不绑定旧窗口/旧菜单。一个动作不能并行恢复两次。
          return (pending ??= history
            .restore(removed, () => check(scope.signal))
            .then(
              (count) => {
                if (count) historyRevision.value++;
                restored = true;
                removed = [];
                return count;
              },
              (error: unknown) => {
                if (isStorageError(error)) warn('files.storage');
                throw error;
              },
            )
            .finally(() => {
              pending = undefined;
            }));
        },
      };
    }
    return {
      list,
      get revision() {
        return historyRevision.value;
      },
      open: openRecent,
      remove: (id, isCurrent) => forget(id, isCurrent),
      clear: (isCurrent) => forget(undefined, isCurrent),
    };
  }
  function isStorageError(error: unknown) {
    return !(
      error instanceof FileFailure &&
      (error.code === 'cancelled' || error.code === 'scope')
    );
  }
  const actions: FileActions = {
    pick: () => pick(),
    recentFiles: recentActions(),
  };
  return {
    actions,
    openPreview: (file: File) => open({ file, source: 'app' }, {}),

    drop,
    dispose,
    forWindow: (instance: WindowViewSource) => connect(instance)?.files,
  };
}
