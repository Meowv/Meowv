import { onBeforeUnmount, shallowRef, watch, type Ref } from 'vue';

/**
 * 远程组件数据的共享结构。
 *
 * `RemoteState` 刻意采用可辨识联合，而不是 `{ data, loading, error }`：
 * 三个独立布尔值可能同时处于“加载中且就绪且出错”，
 * 这正是跳转后仍有旧旋转动画的来源。任一时刻只有一种状态。
 */

export type RemoteState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'empty' }
  | { status: 'error'; message: string };

/** 载荷没有数据行时为 true。 */
function isEmptyPayload(data: unknown): boolean {
  if (data === null || typeof data !== 'object') return false;
  const { items } = data as { items?: unknown };
  return Array.isArray(items) && items.length === 0;
}

interface RemoteDataHandle<T> {
  state: Ref<RemoteState<T>>;
  refresh: () => void;
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Unknown error';
}

/**
 * 执行加载器并用每次请求独立的 `AbortController` 跟踪状态。
 * `deps` 变化会中止旧请求，避免迟到的响应覆盖新状态。
 */
export function useRemoteData<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: () => unknown[] = () => [],
  options: { immediate?: boolean; enabled?: () => boolean } = {},
): RemoteDataHandle<T> {
  const state = shallowRef<RemoteState<T>>({ status: 'idle' });
  let controller: AbortController | null = null;
  let pending = false;

  function run(): void {
    if (options.enabled?.() === false) {
      pending = true;
      return;
    }
    pending = false;
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;

    state.value = { status: 'loading' };
    loader(signal)
      .then((data) => {
        if (signal.aborted) return;
        state.value = isEmptyPayload(data) ? { status: 'empty' } : { status: 'ready', data };
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        state.value = { status: 'error', message: describeError(error) };
      });
  }

  if (options.immediate !== false) run();

  watch(deps, () => run(), { deep: true });

  if (options.enabled) {
    watch(options.enabled, (enabled) => {
      if (enabled) {
        if (pending) run();
      } else if (state.value.status === 'loading') {
        controller?.abort();
        controller = null;
        pending = true;
        state.value = { status: 'idle' };
      }
    });
  }

  onBeforeUnmount(() => {
    controller?.abort();
    controller = null;
  });

  return { state, refresh: run };
}
