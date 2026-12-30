import type { StorageScope } from './namespace';

/** 初次读取存储的生命周期状态。 */
type HydrationStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * 一次存储读取的结果。
 *
 * `superseded` 不是错误：读取期间请求了更新的作用域，
 * 调用方**不得**应用该结果。
 */
interface HydrationOutcome<T> {
  status: 'applied' | 'superseded' | 'failed';
  value?: T;
  error?: unknown;
}

/**
 * 让异步存储读取与作用域切换串行化。
 *
 * “读取我的桌面”Promise 可能在登录或切换账号之后才完成。
 * 没有代次标记时，匿名作用域的迟到响应会覆盖刚登录的作用域，造成账号串数据。
 * 只允许应用一次读取，且必须属于最近请求的作用域。
 */
export class HydrationCoordinator {
  private generation = 0;
  private current: StorageScope | null = null;
  private state: HydrationStatus = 'idle';

  get status(): HydrationStatus {
    return this.state;
  }

  /** 当前被视为权威数据的作用域（若有）。 */
  get activeScope(): StorageScope | null {
    return this.current;
  }

  /** 为 `scope` 执行 `load`，仅当没有更新请求时才应用结果。 */
  async hydrate<T>(
    scope: StorageScope,
    load: (signal: AbortSignal) => Promise<T>,
    apply: (value: T) => void,
  ): Promise<HydrationOutcome<T>> {
    const generation = ++this.generation;
    this.current = scope;
    this.state = 'loading';

    const controller = new AbortController();

    try {
      const value = await load(controller.signal);
      if (!this.isCurrent(generation)) return { status: 'superseded' };
      apply(value);
      this.state = 'ready';
      return { status: 'applied', value };
    } catch (error) {
      if (!this.isCurrent(generation)) return { status: 'superseded' };
      this.state = 'error';
      return { status: 'failed', error };
    } finally {
      controller.abort();
    }
  }

  /** `generation` 是否仍是最新请求。 */
  isCurrent(generation: number): boolean {
    return generation === this.generation;
  }

  /** 当前代次；多步流程中需层层传递以保持一致。 */
  get token(): number {
    return this.generation;
  }

  /** 使进行中的读取失效，如登出或切换服务端。 */
  invalidate(): void {
    this.generation++;
    this.current = null;
    this.state = 'idle';
  }
}
