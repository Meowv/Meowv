// 同源文件操作共享锁。没有 Web Locks 时至少串行化当前页面的写操作。
let tail = Promise.resolve();
export function withFileWrite<T>(write: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (navigator.locks) return navigator.locks.request('meowv-os:file-write', { signal }, write);
  const result = tail.then(() => {
    signal?.throwIfAborted();
    return write();
  });
  tail = result.then(
    () => {},
    () => {},
  );
  return result;
}
