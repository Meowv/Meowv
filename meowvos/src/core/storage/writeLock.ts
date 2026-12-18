// 同源写操作共享锁。没有 Web Locks 时至少串行化当前页面的写操作。
const tails = new Map<string, Promise<void>>();
export async function withWriteLock<T>(
  key: string,
  write: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (navigator.locks) return navigator.locks.request(key, { signal }, write);
  const result = (tails.get(key) ?? Promise.resolve()).then(() => {
    signal?.throwIfAborted();
    return write();
  });
  const tail = result.then(
    () => {},
    () => {},
  );
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return result;
}
