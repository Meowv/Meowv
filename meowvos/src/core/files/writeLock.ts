import { withWriteLock } from '../storage/writeLock';
export function withFileWrite<T>(write: () => Promise<T>, signal?: AbortSignal) {
  return withWriteLock('meowv-os:file-write', write, signal);
}
