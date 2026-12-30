import type { AsyncStorage } from './storage';
import { buildStorageKey, scopePrefix, type StorageScope } from './namespace';

/**
 * 绑定到单一 `<origin, userId>` 作用域的存储视图。
 *
 * 调用方使用逻辑键（`layout`、`settings`），物理键由此推导；
 * 忘记加前缀而误读其他账号记录的情况不会发生。
 */
export class ScopedStorage {
  constructor(
    private readonly storage: AsyncStorage,
    readonly scope: StorageScope,
  ) {}

  /** 本作用域内逻辑键对应的物理键；供测试与诊断使用。 */
  keyOf(logicalKey: string): string {
    return buildStorageKey(logicalKey, this.scope);
  }

  async get(logicalKey: string): Promise<string | null> {
    return this.storage.get(this.keyOf(logicalKey));
  }

  async set(logicalKey: string, value: string): Promise<void> {
    await this.storage.set(this.keyOf(logicalKey), value);
  }

  async remove(logicalKey: string): Promise<void> {
    await this.storage.remove(this.keyOf(logicalKey));
  }

  async keys(): Promise<string[]> {
    return this.storage.keys(scopePrefix(this.scope));
  }

  /**
   * 读取并解析 JSON 记录。
   *
   * 记录不存在**或损坏**时返回 `null`。损坏通过可选的 `onCorrupt` 回调上报而不抛异常，
   * 因为单条坏记录不应阻断应用启动。
   */
  async getJson<T>(
    logicalKey: string,
    onCorrupt?: (raw: string, error: unknown) => void,
  ): Promise<T | null> {
    const raw = await this.get(logicalKey);
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch (error) {
      onCorrupt?.(raw, error);
      return null;
    }
  }

  async setJson(logicalKey: string, value: unknown): Promise<void> {
    await this.set(logicalKey, JSON.stringify(value));
  }

  /** 清除本作用域内所有记录，仅用于“恢复默认”，不用于登出。 */
  async clear(): Promise<void> {
    const keys = await this.keys();
    await Promise.all(keys.map((key) => this.storage.remove(key)));
  }
}
