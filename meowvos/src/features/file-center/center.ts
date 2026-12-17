import { computed, onScopeDispose, shallowRef, watch } from 'vue';
import type { Translate } from '@/i18n';
import type { FileActions, WindowFiles, SaveResult } from '@/contracts/files';
import type { WindowGateway, WindowViewSource } from '@/contracts/windows';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  FileFailure,
  fileFailure,
  type FileHandler,
  type LocalFile,
  type RecentFile,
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
import { RecentFiles } from '@/core/files/recent';
import { showToast } from '@/shared/composables/useToast';

export interface RegisteredHandler extends FileHandler {
  prepare: () => Promise<unknown>;
}
export type FileDialog =
  | { kind: 'recent'; rows: RecentFile[]; loading: boolean; appId?: string }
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
    if (current && current.kind !== 'recent') current.finish();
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
      recent: () => {
        if (!signal.aborted) void recent(appId);
      },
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
  ) {
    check(signal);
    const handler = await choose(input.file, appId, force, signal);
    check(signal);
    const { windowId, instanceId } = handler;
    const documentId = instanceId ? fileId() : undefined;
    const id = instanceId ? instanceId(documentId) : windowId;
    if (!id) throw new FileFailure('load');
    await prepare(handler, signal);
    check(signal);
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

  async function recent(appId?: string) {
    if (!enabled() || dialog.value) return;
    const state: FileDialog = { kind: 'recent', rows: [], loading: true, appId };
    dialog.value = state;
    try {
      const rows = storage ? await history.list() : [];
      if (dialog.value === state)
        dialog.value = {
          ...state,
          loading: false,
          rows: rows.filter((row) => !appId || row.appId === appId),
        };
    } catch {
      if (dialog.value === state) {
        close();
        warn('files.storage');
      }
    }
  }
  async function remove(id?: string) {
    const state = dialog.value;
    if (state?.kind !== 'recent' || !enabled()) return;
    try {
      await history.remove(id);
      if (dialog.value === state)
        dialog.value = { ...state, rows: state.rows.filter((row) => id && row.id !== id) };
    } catch {
      warn('files.storage');
    }
  }
  async function reopen(row: RecentFile, reselect = false, force = false) {
    const state = dialog.value;
    if (state?.kind !== 'recent' || !state.rows.includes(row) || !enabled()) return;
    try {
      let input: LocalFile;
      if (!row.handle || reselect) {
        const [item] = await pickFiles(false, scope.signal);
        if (!item) return;
        if (item instanceof FileFailure) throw item;
        if (item.file.name !== row.name || item.file.size !== row.size)
          throw new FileFailure('mismatch');
        input = item;
      } else
        input = {
          file: await readHandle(row.handle, scope.signal),
          handle: row.handle,
          source: 'recent',
        };
      if (dialog.value !== state) return;
      close();
      await open(input, force ? undefined : row.appId, force, scope.signal, row.id);
    } catch (reason) {
      const { code, presented } = fileFailure(reason);
      if (presented) return;
      if (code === 'permission' || code === 'missing' || code === 'read') {
        if (dialog.value === state)
          dialog.value = {
            ...state,
            rows: state.rows.map((item) => (item === row ? { ...row, handle: undefined } : item)),
          };
      }
      if (code !== 'cancelled') warn('files.' + code);
    }
  }
  function pickFromRecent() {
    const state = dialog.value;
    if (state?.kind !== 'recent') return;
    close();
    void pick(state.appId);
  }
  const actions: FileActions = { pick: () => pick(), recent: () => void recent() };
  return {
    actions,
    pickFromRecent,
    dialog,
    busy,
    close,
    remove,
    reopen,
    drop,
    dispose,
    forWindow: (instance: WindowViewSource) => connect(instance)?.files,
  };
}
