import { FileFailure, fileFailure } from '@/domain/file';
import { FILE_TIMEOUT_MS } from '@/core/files/sessions';
export interface RegisteredHandler {
  appId: string;
  windowId: string;
  prepare: () => Promise<unknown>;
}
export async function prepare(handler: RegisteredHandler, signal: AbortSignal) {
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
