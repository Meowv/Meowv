/**
 * 存储适配器：纯 Web。
 *
 * localStorage 是同步的，而调用方需要异步契约，因此所有适配器都基于 Promise。
 * 当 localStorage 被禁用（隐私模式、内嵌 WebView）时，写入退化为内存存储：
 * 当前标签页仍可用，并报告数据未持久化，而不是静默丢弃写入。
 */

type StorageKind = 'localStorage' | 'memory';

/**
 * 存储可用性。`read-only` 与 `quota-exceeded` 是运行期才可能出现的降级，
 * 调用方必须把它们当作“没有持久化”处理，而不是假装写入成功。
 */
export type StorageStatus = 'available' | 'read-only' | 'quota-exceeded' | 'unavailable';

/** 把浏览器写入异常归类为可展示的存储状态。 */
export function classifyStorageError(error: unknown): StorageStatus {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED')
    return 'quota-exceeded';
  if (name === 'SecurityError' || name === 'NotAllowedError' || name === 'InvalidAccessError')
    return 'read-only';
  return 'unavailable';
}

/** 异步字符串键值存储；JSON 编码由调用方负责。 */
export interface AsyncStorage {
  readonly kind: StorageKind;
  /** 当前可用性；未实现的适配器视为 `available`。 */
  readonly status?: StorageStatus;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** 全部已知键，可按前缀过滤。 */
  keys(prefix?: string): Promise<string[]>;
}

/** 指定后端在当前运行环境不可用时抛出。 */
class StorageUnavailableError extends Error {
  constructor(
    readonly kind: StorageKind,
    reason: string,
  ) {
    super(`Storage backend '${kind}' is unavailable: ${reason}`);
    this.name = 'StorageUnavailableError';
  }
}

class LocalStorageAdapter implements AsyncStorage {
  readonly kind = 'localStorage' as const;
  private current: StorageStatus = 'available';

  constructor(private readonly store: Storage) {
    if (!store) throw new StorageUnavailableError('localStorage', 'no Storage instance supplied');
  }

  get status(): StorageStatus {
    return this.current;
  }

  static isSupported(store?: Storage): boolean {
    const target = store ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!target) return false;
    try {
      // Safari 隐私模式暴露了 API，但写入会抛异常。
      const probe = '__meowv-os_probe__';
      target.setItem(probe, '1');
      target.removeItem(probe);
      return true;
    } catch {
      return false;
    }
  }

  async get(key: string): Promise<string | null> {
    return this.store.getItem(key);
  }

  async set(key: string, value: string): Promise<void> {
    try {
      this.store.setItem(key, value);
      this.current = 'available';
    } catch (error) {
      this.current = classifyStorageError(error);
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    try {
      this.store.removeItem(key);
      this.current = 'available';
    } catch (error) {
      this.current = classifyStorageError(error);
      throw error;
    }
  }

  async keys(prefix = ''): Promise<string[]> {
    const result: string[] = [];
    for (let i = 0; i < this.store.length; i++) {
      const key = this.store.key(i);
      if (key !== null && key.startsWith(prefix)) result.push(key);
    }
    return result;
  }
}

/** 兜底后端：维持当前会话，但刷新后不保留。 */
export class MemoryStorageAdapter implements AsyncStorage {
  readonly kind = 'memory' as const;
  readonly status: StorageStatus = 'unavailable';

  private readonly values = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.values.delete(key);
  }

  async keys(prefix = ''): Promise<string[]> {
    return [...this.values.keys()].filter((key) => key.startsWith(prefix));
  }
}

/** 创建当前可用的最佳适配器；localStorage 被禁用时也不抛异常。 */
export function createStorage(
  deps: { localStorage?: Storage; preferMemory?: boolean } = {},
): AsyncStorage {
  const store =
    deps.localStorage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!deps.preferMemory && store && LocalStorageAdapter.isSupported(store)) {
    return new LocalStorageAdapter(store);
  }
  return new MemoryStorageAdapter();
}
