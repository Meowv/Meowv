import { PREVIEW_BATCH_LIMIT } from '@/domain/file';
import { computed, onScopeDispose, shallowRef, watch } from 'vue';
import type { Translate } from '@/i18n';
import type {
  FileActions,
  SaveData,
  PreviewSource,
  RecentFileActions,
  RecentFileChange,
  RecentFileOpenResult,
  SaveResult,
  WindowFiles,
} from '@/contracts/files';
import type { WindowGateway, WindowViewSource } from '@/contracts/windows';
import { getSystemApp } from '@/domain/systemApps';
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

type OpenIntent = 'auto' | 'scoped' | 'choose' | 'preview' | 'recent' | 'dedicated';
interface OpenBatch {
  id: string;
  previews: number;
  dispatchedPreview: boolean;
}
interface OpenRequest {
  order?: number;
  intent: OpenIntent;
  appId?: string;
  signal?: AbortSignal;
  recentId?: string;
  isCurrent?: () => boolean;
  batch?: OpenBatch;
}

interface Options {
  handlers: readonly RegisteredHandler[];
  unavailable?: readonly FileHandler[];
  storage: ScopedStorage | null;
  windows: WindowGateway;
  instances: () => readonly WindowViewSource[];
  interactive: () => boolean;
  t: Translate;
}

export function useFileCenter({
  handlers,
  unavailable = [],
  storage,
  windows,
  instances,
  interactive,
  t,
}: Options) {
  const preview = handlers.find((handler) => handler.role === 'preview');
  const activeDedicated = new Map(
    handlers
      .filter((handler) => handler.role !== 'preview')
      .map((handler) => [handler.appId, handler]),
  );
  const catalog: readonly FileHandler[] = [...activeDedicated.values(), ...unavailable];
  const previewSources = new WeakMap<Readonly<FileSession>, PreviewSource>();
  let activePreviewBatch: string | undefined;
  let requestOrder = 0;
  let previewGeneration = 0;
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
  function matching(file: Pick<File, 'name' | 'type'>) {
    const { key, handlers: declared } = matchFile(file, catalog);
    const dedicated = declared.flatMap(({ appId }) => {
      const handler = activeDedicated.get(appId);
      return handler ? [handler] : [];
    });
    return { key, dedicated, unavailable: declared.length > 0 && dedicated.length === 0 };
  }

  async function choose(
    file: File,
    request: OpenRequest,
    signal: AbortSignal,
  ): Promise<{ handler: RegisteredHandler; dedicated: RegisteredHandler[] } | 'offer-preview'> {
    const { key, dedicated, unavailable } = matching(file);
    if (unavailable) throw new FileFailure('unavailable');
    const { intent, appId } = request;
    if (intent === 'preview' || (intent === 'recent' && preview && appId === preview.appId)) {
      if (!preview) throw new FileFailure('unsupported');
      return { handler: preview, dedicated };
    }
    let candidates = appId ? dedicated.filter((handler) => handler.appId === appId) : dedicated;
    if (intent === 'choose' && preview) candidates = [...dedicated, preview];
    if (!candidates.length) {
      if (intent === 'auto' && preview) return { handler: preview, dedicated };
      // 仅 App 内主动选择/拖入的不匹配可提示一次；失权等异常不进入这里。
      if (intent === 'scoped' && preview) return 'offer-preview';
      throw new FileFailure('unsupported');
    }
    if (candidates.length === 1 && !(intent === 'choose' && preview))
      return { handler: candidates[0]!, dedicated };
    const preference = 'file-default:' + key;
    if (intent !== 'choose' && intent !== 'dedicated') {
      const id = await storage?.get(preference).catch(() => null);
      const preferred = candidates.find((handler) => handler.appId === id);
      if (preferred) return { handler: preferred, dedicated };
    }
    checkContext(signal, request.isCurrent);
    if (dialog.value) throw new FileFailure('cancelled');
    const handler = await new Promise<RegisteredHandler>((resolve, reject) => {
      signal.addEventListener('abort', close, { once: true });
      dialog.value = {
        kind: 'choose',
        name: file.name,
        handlers: candidates,
        finish(id, remember) {
          signal.removeEventListener('abort', close);
          dialog.value = undefined;
          const chosen = candidates.find((entry) => entry.appId === id);
          if (!chosen) return reject(new FileFailure('cancelled'));
          if (remember && chosen.role !== 'preview')
            void storage?.set(preference, chosen.appId).catch(() => warn('files.storage'));
          resolve(chosen);
        },
      };
    });
    return { handler, dedicated };
  }

  function report(reason: unknown) {
    const { code, presented } = fileFailure(reason);
    if (!presented && code !== 'cancelled' && code !== 'scope') warn('files.' + code);
  }

  function connect(instance: WindowViewSource) {
    const existing = ports.get(instance);
    if (existing) return existing;
    const handler = handlers.find((h) => h.windowId === (instance.featureId ?? instance.id));
    if (!handler || !instances().includes(instance) || scope.signal.aborted) return;
    const { appId, operations } = handler;
    const isPreview = handler.role === 'preview';
    const target = (isPreview ? { intent: 'preview' } : { intent: 'scoped', appId }) as OpenRequest;
    const inbox = new FileInbox({ scopeKey, appId, instanceId: instance.id });
    const { signal } = inbox;
    const versions = new WeakMap<FileSession, LocalFile>();
    function current(session: FileSession) {
      check(signal);
      if (!inbox.owns(session)) throw new FileFailure('expired');
      return versions.get(session) ?? session;
    }
    function saveCopy(data: SaveData, name: string) {
      check(signal);
      if (isPreview || !operations.includes('edit')) throw new FileFailure('permission');
      return saveAs(
        async (selected) => {
          check(signal);
          if (!matching({ name: selected, type: '' }).dedicated.includes(handler!))
            throw new FileFailure('unsupported');
          return typeof data === 'function' ? data(selected) : data;
        },
        name,
        signal,
      );
    }
    async function save(session: FileSession, data: SaveData): Promise<SaveResult> {
      if (isPreview) throw new FileFailure('permission');
      const input = current(session);
      if (!operations.includes('edit')) throw new FileFailure('permission');
      const blob = typeof data === 'function' ? await data(input.file.name) : data;
      let result: SaveResult;
      try {
        result = await saveFile(input, blob, { signal });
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
            ? await saveCopy(data, input.file.name)
            : await saveFile(input, blob, { signal, overwrite: true });
      }
      if (result.status === 'saved')
        versions.set(session, { file: result.file, handle: result.handle, source: input.source });
      return result;
    }
    const pickLocal = () => pick({ ...target, signal });
    const dropLocal = (event: DragEvent) => drop(event, { ...target, signal });
    const recent = recentActions(appId, signal);
    const files: WindowFiles = {
      receive: (receiver) => {
        if (isPreview) throw new FileFailure('permission');
        return inbox.receive(receiver);
      },
      pick: pickLocal,
      pickWith: preview && !isPreview ? () => pick({ intent: 'choose', signal }) : undefined,
      recentFiles: recent,
      preview: isPreview
        ? Object.freeze({
            pick: pickLocal,
            drop: dropLocal,
            recentFiles: recent,
            receive(receiver: (source: PreviewSource) => void) {
              return inbox.receive((session) => {
                const source = previewSources.get(session);
                if (!source) throw new FileFailure('permission');
                receiver(source);
              });
            },
          })
        : undefined,
      open: (input) => open(input, { ...target, signal }),
      openWith: (input, mode = 'choose') =>
        open(input, { intent: mode === 'prefer' ? 'auto' : 'choose', signal }),
      drop: dropLocal,
      save,
      saveAs: saveCopy,
      async readRevision(session) {
        if (isPreview) throw new FileFailure('permission');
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

  async function open(selection: LocalFile | Promise<LocalFile | undefined>, request: OpenRequest) {
    const generation = request.order ?? ++requestOrder;
    const input = await selection;
    if (!input) return;
    const { signal = scope.signal, recentId, isCurrent, batch } = request;
    checkContext(signal, isCurrent);
    const decision = await choose(input.file, request, signal);
    checkContext(signal, isCurrent);
    if (decision === 'offer-preview') {
      showToast(t('files.previewOffer'), {
        kind: 'info',
        key: 'files-preview-offer',
        action: {
          label: t('files.usePreview'),
          run: () => {
            void open(input, { intent: 'preview', signal, isCurrent }).catch(report);
          },
        },
      });
      throw new FileFailure('unsupported', true);
    }
    const { handler, dedicated } = decision;
    const isPreview = handler.role === 'preview';
    if (isPreview && batch && batch.previews >= PREVIEW_BATCH_LIMIT)
      throw new FileFailure('previewLimit');
    const { windowId, instanceId } = handler;
    const documentId = instanceId ? fileId() : undefined;
    const id = instanceId ? instanceId(documentId) : windowId;
    if (!id) throw new FileFailure('load');
    if (isPreview) {
      if (generation < previewGeneration) throw new FileFailure('cancelled');
      previewGeneration = generation;
    }
    const previousWindow = isPreview
      ? instances().find((instance) => instance.id === id)
      : undefined;
    await prepare(handler, signal);
    if (
      isPreview &&
      (generation !== previewGeneration ||
        (previousWindow && !instances().includes(previousWindow)))
    )
      throw new FileFailure('cancelled');
    checkContext(signal, isCurrent);
    const existing = instances().find((instance) => instance.id === id);
    if (existing && (existing.featureId ?? existing.id) !== windowId) throw new FileFailure('load');
    if (isPreview && batch?.dispatchedPreview) {
      if (!existing || activePreviewBatch !== batch.id) throw new FileFailure('cancelled');
    } else {
      if (!windows.openFeature?.(windowId, documentId)) throw new FileFailure('load');
      if (isPreview) activePreviewBatch = batch?.id;
    }
    const instance = instances().find((item) => item.id === id);
    const port = instance && connect(instance);
    if (!port || port.inbox.target.appId !== handler.appId) throw new FileFailure('load');
    if (!isPreview) {
      await port.inbox.send(input);
      if (!scope.signal.aborted && storage)
        await history.remember(input, handler.appId, recentId).catch(() => warn('files.storage'));
      return;
    }

    if (batch) {
      batch.dispatchedPreview = true;
      batch.previews++;
    }
    // 即使输入含原句柄，预览收件人只能看明示的一次性只读对象。
    await port.inbox.send({ file: input.file, source: input.source }, (session) => {
      let ready = false;
      const first = dedicated[0];
      previewSources.set(
        session,
        Object.freeze({
          id: session.id,
          file: input.file,
          signal: session.signal,
          batchKey: batch?.id,
          markReady() {
            if (
              ready ||
              !storage ||
              scope.signal.aborted ||
              session.signal.aborted ||
              dedicated.length
            )
              return;
            ready = true;
            void history
              .remember(input, handler.appId, recentId)
              .catch(() => warn('files.storage'));
          },
          dedicated:
            first &&
            Object.freeze({
              label:
                dedicated.length === 1
                  ? t(getSystemApp(first.appId)?.titleKey ?? first.appId)
                  : t('files.otherApp'),
              open: (isCurrent?: () => boolean) =>
                open(input, { intent: 'dedicated', signal: session.signal, isCurrent }).catch(
                  report,
                ),
            }),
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
  async function pick(request: OpenRequest = { intent: 'auto' }) {
    const signal = request.signal ?? scope.signal;
    if (enabled() && !dialog.value && !signal.aborted)
      await batch(pickFiles(true, signal), request);
  }
  function drop(event: DragEvent, request: OpenRequest = { intent: 'auto' }) {
    const signal = request.signal ?? scope.signal;
    if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
    if (
      request.intent === 'auto' &&
      event.target instanceof Element &&
      event.target.closest(
        '[data-window-host],[data-system-menu-bar],[data-meowv-os-modal],[role="menu"],[data-file-dropzone]',
      )
    )
      return;
    event.preventDefault();
    const allowed = enabled() && !dialog.value && !signal.aborted;
    if (event.type === 'dragover') event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
    if (event.type === 'drop' && allowed) void batch(readDrop(event.dataTransfer), request);
  }

  function checkContext(signal: AbortSignal, isCurrent?: () => boolean) {
    check(signal);
    if (isCurrent && !isCurrent()) throw new FileFailure('cancelled');
  }
  function recentActions(appId?: string, signal = scope.signal): RecentFileActions {
    const matches = (row: RecentEntry) =>
      !appId ||
      (preview && appId === preview.appId
        ? row.appId === appId
        : (!row.appId || row.appId === appId) &&
          matching(row).dedicated.some((handler) => handler.appId === appId));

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
          {
            intent: 'recent',
            order,
            appId: appId || row.appId || undefined,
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
  const actions: FileActions = {
    pick: () => pick(),
    pickWith: preview ? () => pick({ intent: 'choose' }) : undefined,
    recentFiles: recentActions(),
  };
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
