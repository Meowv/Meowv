export const idle = (callback: () => void): number =>
  'requestIdleCallback' in globalThis
    ? globalThis.requestIdleCallback(callback, { timeout: 900 })
    : (globalThis.setTimeout(callback, 180) as unknown as number);

export const cancelIdle = (handle: number): void => {
  if ('cancelIdleCallback' in globalThis) globalThis.cancelIdleCallback(handle);
  else globalThis.clearTimeout(handle);
};

export function waitForPage<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new DOMException('书籍页面渲染已取消。', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => reject(new DOMException('书籍页面渲染已取消。', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    void promise.then(
      (value) => {
        signal.removeEventListener('abort', abort);
        resolve(value);
      },
      (reason) => {
        signal.removeEventListener('abort', abort);
        reject(reason);
      },
    );
  });
}
