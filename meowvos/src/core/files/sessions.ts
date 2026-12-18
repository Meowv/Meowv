import type { FileReceiver } from '@/contracts/files';
import {
  FileFailure,
  fileFailure,
  type FileHandler,
  type FileSession,
  type FileTarget,
  type LocalFile,
} from '@/domain/file';

export const FILE_TIMEOUT_MS = 60_000;

export function fileId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
}

export function matchFile<T extends FileHandler>(
  file: Pick<File, 'name' | 'type'>,
  registry: readonly T[],
) {
  const name = file.name.toLowerCase();
  const suffixes = registry.flatMap((h) =>
    h.extensions.map((ext) => ext.toLowerCase().replace(/^\.?/, '.')),
  );
  const suffix = suffixes
    .filter((ext) => name.endsWith(ext))
    .sort((a, b) => b.length - a.length)[0];
  const mime = file.type.toLowerCase();
  const handlers = registry.filter((h) =>
    suffix
      ? h.extensions.some((ext) => ext.toLowerCase().replace(/^\.?/, '.') === suffix)
      : !name.includes('.') && mime && h.mimeTypes?.some((type) => type.toLowerCase() === mime),
  );
  handlers.sort((a, b) => (b.defaultPriority ?? 0) - (a.defaultPriority ?? 0));
  return { key: suffix ?? mime, handlers };
}

interface Pending {
  session: FileSession;
  timer: ReturnType<typeof setTimeout>;
  resolve: (session: FileSession) => void;
  reject: (reason: FileFailure) => void;
}

/** 单一窗口实例私有队列。组件晚于 openFeature 挂载，重复激活不覆盖之前的投递。 */
export class FileInbox {
  private readonly controller = new AbortController();
  readonly signal = this.controller.signal;
  private readonly pending = new Set<Pending>();
  private readonly owned = new WeakSet<FileSession>();
  private receiver?: FileReceiver;
  private active?: Pending;
  constructor(readonly target: FileTarget) {}

  owns(session: FileSession) {
    return !this.signal.aborted && this.owned.has(session);
  }
  send(input: LocalFile, describe?: (session: FileSession) => void): Promise<FileSession> {
    if (this.signal.aborted) return Promise.reject(new FileFailure('expired'));
    const session = Object.freeze({
      ...input,
      ...this.target,
      id: fileId(),
      createdAt: Date.now(),
      signal: this.signal,
    });
    describe?.(session);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(item);
        reject(new FileFailure('expired'));
      }, FILE_TIMEOUT_MS);
      const item = { session, resolve, reject, timer };
      this.pending.add(item);
      void this.deliver();
    });
  }
  receive(receiver: FileReceiver) {
    if (this.signal.aborted || this.receiver) throw new FileFailure('expired');
    this.receiver = receiver;
    void this.deliver();
    return () => {
      if (this.receiver === receiver) this.receiver = undefined;
    };
  }
  private async deliver() {
    if (this.active || !this.receiver) return;
    const item = this.pending.values().next().value;
    if (!item) return;
    this.active = item;
    clearTimeout(item.timer);
    this.pending.delete(item);
    this.owned.add(item.session);
    try {
      await this.receiver(item.session);
      if (!this.signal.aborted) item.resolve(item.session);
    } catch (reason) {
      this.owned.delete(item.session);
      item.reject(fileFailure(reason));
    } finally {
      this.active = undefined;
      void this.deliver();
    }
  }
  dispose(code: 'scope' | 'expired' | 'load' = 'expired') {
    this.controller.abort();
    this.receiver = undefined;
    this.active?.reject(new FileFailure(code));
    this.active = undefined;
    for (const item of this.pending) {
      clearTimeout(item.timer);
      item.reject(new FileFailure(code));
    }
    this.pending.clear();
  }
}
