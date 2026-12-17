import { computed, onScopeDispose, shallowRef, watch } from 'vue';
import type { Translate } from '@/i18n';
import type {
  FileActions,
  RecentFileActions,
  RecentFileChange,
  RecentFileOpenResult,
  SaveResult,
  WindowFiles,
} from '@/contracts/files';
import type { WindowGateway, WindowViewSource } from '@/contracts/windows';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  FileFailure,
  fileFailure,
  type FileHandler,
  type LocalFile,
  type FileSession,
} from '@/domain/file';
import { FILE_TIMEOUT_MS, FileInbox, fileId, matchFile } from '@/core/files/sessions';
import {
  pickFiles,
  readHandle,
  saveFile,
  saveAs,
  readDrop,
  type FileSelection,
} from '@/core/files/browser';
import { RecentFiles, sameRecentEntry, type RecentEntry } from '@/core/files/recent';
import { showToast } from '@/shared/composables/useToast';

export interface RegisteredHandler extends FileHandler {
  prepare: () => Promise<unknown>;
}
export type FileDialog =
  | {
      kind: 'choose';
      name: string;
      handlers: FileHandler[];
      finish: (appId?: string, remember?: boolean) => void;
    }
  | { kind: 'conflict'; name: string; finish: (choice?: 'overwrite' | 'saveAs') => void };

async function prepare(handler: RegisteredHandler, signal: AbortSignal) {
  if (signal.aborted) throw new FileFailure('scope');
  let cleanup: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    const cancel = () => reject(new FileFailure('scope'));
    const timer = setTimeout(() => reject(new FileFailure('expired')), FILE_TIMEOUT_MS);
    signal.addEventListener('abort', cancel, { once: true });
    cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    };
  });
  try {
    await Promise.race([handler.prepare(), cancelled]);
  } catch (reason) {
    throw fileFailure(reason, 'load');
  } finally {
    cleanup!();
  }
}

interface Options {
  handlers: readonly RegisteredHandler[];
  storage: ScopedStorage | null;
  windows: WindowGateway;
  instances: () => readonly WindowViewSource[];
  interactive: () => boolean;
  t: Translate;
}

export function useFileCenter({ handlers, storage, windows, instances, interactive, t }: Options) {
  const scopeKey = storage?.keyOf('files') ?? fileId();
  const history = new RecentFiles(scopeKey);
  const scope = new AbortController();
  const dialog = shallowRef<FileDialog>();
  const busy = computed(() => !!dialog.value);
  const ports = new Map<WindowViewSource, { inbox: FileInbox; files: WindowFiles }>();
  const enabled = () => !scope.signal.aborted && interactive();
  const warn = (key: string) => {
    if (enabled()) showToast(t(key), { kind: 'warning' });
  };
  function close() {
    const current = dialog.value;
    dialog.value = undefined;
    current?.finish();
  }
  function dispose() {
    scope.abort();
    close();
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
  watch(
    interactive,
    (allowed) => {
      if (!allowed) close();
    },
    { flush: 'sync' },
  );

  function check(signal = scope.signal) {
    if (scope.signal.aborted || signal.aborted) throw new FileFailure('scope');
    if (!enabled()) throw new FileFailure('cancelled');
  }
  async function choose(
    file: File,
    appId: string | undefined,
    force: boolean,
    signal: AbortSignal,
  ) {
    const { key, handlers: matches } = matchFile(file, handlers);
    const candidates = appId ? matches.filter((h) => h.appId === appId) : matches;
    if (!candidates.length) throw new FileFailure('unsupported');
    if (candidates.length === 1) return candidates[0];
    const preference = 'file-default:' + key;
    if (!force) {
      const id = await storage?.get(preference).catch(() => null);
      const preferred = candidates.find((h) => h.appId === id);
      if (preferred) return preferred;
    }
    check(signal);
    if (dialog.value) throw new FileFailure('cancelled');
    return new Promise<RegisteredHandler>((resolve, reject) => {
      signal.addEventListener('abort', close, { once: true });
      dialog.value = {
        kind: 'choose',
        name: file.name,
        handlers: candidates,
        finish(id, remember) {
          signal.removeEventListener('abort', close);
          dialog.value = undefined;
          const handler = candidates.find((h) => h.appId === id);
          if (!handler) return reject(new FileFailure('cancelled'));
          if (remember)
            void storage?.set(preference, handler.appId).catch(() => warn('files.storage'));
          resolve(handler);
        },
      };
    });
  }

  function connect(instance: WindowViewSource) {
    const existing = ports.get(instance);
    if (existing) return existing;
    const handler = handlers.find((h) => h.windowId === (instance.featureId ?? instance.id));
    if (!handler || !instances().includes(instance) || scope.signal.aborted) return;
    const { appId, operations } = handler;
    const inbox = new FileInbox({ scopeKey, appId, instanceId: instance.id });
    const { signal } = inbox;
    const versions = new WeakMap<FileSession, LocalFile>();
    function current(session: FileSession) {
      check(signal);
      if (!inbox.owns(session)) throw new FileFailure('expired');
      return versions.get(session) ?? session;
    }
    async function save(session: FileSession, data: Blob): Promise<SaveResult> {
      const input = current(session);
      if (!operations.includes('edit')) throw new FileFailure('permission');
      let result: SaveResult;
      try {
        result = await saveFile(input, data, { signal });
      } catch (reason) {
        if (fileFailure(reason).code !== 'conflict' || dialog.value) throw reason;
        check(signal);
        const choice = await new Promise<'overwrite' | 'saveAs' | undefined>((finish) => {
          signal.addEventListener('abort', close, { once: true });
          dialog.value = {
            kind: 'conflict',
            name: input.file.name,
            finish(choice) {
              signal.removeEventListener('abort', close);
              dialog.value = undefined;
              finish(choice);
            },
          };
        });
        check(signal);
        if (!choice) throw new FileFailure('cancelled');
        result =
          choice === 'saveAs'
            ? await saveAs(data, input.file.name, signal)
            : await saveFile(input, data, { signal, overwrite: true });
      }
      if (result.status === 'saved')
        versions.set(session, { file: result.file, handle: result.handle, source: input.source });
      return result;
    }
    const files: WindowFiles = {
      receive: (receiver) => inbox.receive(receiver),
      pick: () => pick(appId, signal),
      recentFiles: recentActions(appId, signal),
      open: (input) => open(input, appId, false, signal),
      openWith: (input) => open(input, undefined, true, signal),
      drop: (event) => drop(event, appId, signal),
      save,
      saveAs: (data, name) => {
        check(signal);
        return saveAs(data, name, signal);
      },
      async readRevision(session) {
        const input = current(session);
        if (!input.handle) throw new FileFailure('missing');
        const file = await readHandle(input.handle, signal);
        return Object.freeze({
          file,
          acceptRevision(replace: () => undefined) {
            // 解析期间若已保存、另存或采纳其他版本，不能回退当前会话的写入基准。
            if (current(session) !== input) throw new FileFailure('conflict');
            replace();
            versions.set(session, { ...input, file });
          },
        });
      },
    };
    const port = { files, inbox };
    ports.set(instance, port);
    return port;
  }

  async function open(
    input: LocalFile,
    appId?: string,
    force = false,
    signal = scope.signal,
    recentId?: string,
    isCurrent?: () => boolean,
  ) {
    checkContext(signal, isCurrent);
    const handler = await choose(input.file, appId, force, signal);
    checkContext(signal, isCurrent);
    const { windowId, instanceId } = handler;
    const documentId = instanceId ? fileId() : undefined;
    const id = instanceId ? instanceId(documentId) : windowId;
    if (!id) throw new FileFailure('load');
    await prepare(handler, signal);
    checkContext(signal, isCurrent);
    const existing = instances().find((instance) => instance.id === id);
    if (existing && (existing.featureId ?? existing.id) !== windowId) throw new FileFailure('load');
    if (!windows.openFeature?.(windowId, documentId)) throw new FileFailure('load');
    const instance = instances().find((item) => item.id === id);
    const port = instance && connect(instance);
    if (!port || port.inbox.target.appId !== handler.appId) throw new FileFailure('load');
    await port.inbox.send(input);
    if (!scope.signal.aborted && storage) {
      await history.remember(input, handler.appId, recentId).catch(() => warn('files.storage'));
    }
  }

  async function batch(selection: Promise<FileSelection>, appId?: string, signal = scope.signal) {
    const failures: FileFailure[] = [];
    let total = 0;
    try {
      const items = await selection;
      total = items.length;
      for (const item of items) {
        if (!enabled() || signal.aborted) return;
        try {
          if (item instanceof FileFailure) throw item;
          await open(item, appId, false, signal);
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
  async function pick(appId?: string, signal = scope.signal) {
    if (enabled() && !dialog.value && !signal.aborted)
      await batch(pickFiles(true, signal), appId, signal);
  }
  function drop(event: DragEvent, appId?: string, signal = scope.signal) {
    if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
    if (
      !appId &&
      event.target instanceof Element &&
      event.target.closest(
        '[data-window-host],[data-system-menu-bar],[data-meowv-os-modal],[role="menu"],[data-file-dropzone]',
      )
    )
      return;
    event.preventDefault();
    const allowed = enabled() && !dialog.value && !signal.aborted;
    if (event.type === 'dragover') event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
    if (event.type === 'drop' && allowed) void batch(readDrop(event.dataTransfer), appId, signal);
  }

  function checkContext(signal: AbortSignal, isCurrent?: () => boolean) {
    check(signal);
    if (isCurrent && !isCurrent()) throw new FileFailure('cancelled');
  }
  function recentActions(appId?: string, signal = scope.signal): RecentFileActions {
    const matches = (row: RecentEntry) =>
      !appId ||
      ((!row.appId || row.appId === appId) &&
        matchFile(row, handlers).handlers.some((handler) => handler.appId === appId));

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
    async function readScope() {
      return (await read()).filter(matches);
    }
    async function list() {
      check(signal);
      const version = ++listVersion;
      const rows = await readScope();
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

        const latest = await readScope().catch(() => undefined);
        checkContext(signal, isCurrent);
        if (!latest) return 'failed';
        if (!latest.some((entry) => sameRecentEntry(entry, row))) return 'cancelled';
        // 只有读出原授权句柄才沿用原条目 ID；重新选择始终走普通“打开文件”。
        await open(
          { file, handle: row.handle, source: 'recent' },
          appId || row.appId || undefined,
          false,
          signal,
          id,
          isCurrent,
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
        id === undefined || !known
          ? new Map((await readScope()).map((row) => [row.id, row]))
          : known;
      ensure();
      let removed: RecentEntry[];
      try {
        removed = await history.remove((row) => {
          const expected = snapshot.get(row.id);
          return (
            (id === undefined || id === row.id) &&
            !!expected &&
            sameRecentEntry(expected, row) &&
            matches(row)
          );
        }, ensure);
      } catch (error) {
        if (isStorageError(error)) warn('files.storage');
        throw error;
      }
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
  const actions: FileActions = { pick: () => pick(), recentFiles: recentActions() };
  return {
    actions,
    dialog,
    busy,
    close,
    drop,
    dispose,
    forWindow: (instance: WindowViewSource) => connect(instance)?.files,
  };
}
