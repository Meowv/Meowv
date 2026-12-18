import { FileFailure, fileFailure, type FileHandler } from '@/domain/file';
import { FILE_TIMEOUT_MS, matchFile } from '@/core/files/sessions';
export interface RegisteredHandler extends FileHandler {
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

export function fileCatalog(
  handlers: readonly RegisteredHandler[],
  unavailable: readonly FileHandler[],
) {
  const preview = handlers.find((handler) => handler.role === 'preview');
  const activeDedicated = new Map(
    handlers
      .filter((handler) => handler.role !== 'preview')
      .map((handler) => [handler.appId, handler]),
  );
  const catalog: readonly FileHandler[] = [...activeDedicated.values(), ...unavailable];
  function matching(file: Pick<File, 'name' | 'type'>) {
    const { key, handlers: declared } = matchFile(file, catalog);
    const dedicated = declared.flatMap(({ appId }) => {
      const handler = activeDedicated.get(appId);
      return handler ? [handler] : [];
    });
    return { key, dedicated, unavailable: declared.length > 0 && dedicated.length === 0 };
  }

  return { preview, matching };
}
