import type { StorageScope } from './namespace'

/** Lifecycle of the initial storage read. */
export type HydrationStatus = 'idle' | 'loading' | 'ready' | 'error'

/**
 * Result of a hydration attempt.
 *
 * `superseded` is not an error: a newer scope was requested while this read was in flight, so the
 * caller must **not** apply the value.
 */
export interface HydrationOutcome<T> {
  status: 'applied' | 'superseded' | 'failed'
  value?: T
  error?: unknown
}

/**
 * Serialises asynchronous storage reads against scope changes.
 *
 * A "read my stored desktop" promise can resolve *after* the user signs in or switches accounts.
 * Without a generation token the late response for the anonymous scope overwrites the freshly
 * signed-in scope — the account-bleed bug. Exactly one hydration may be applied, and it must
 * belong to the most recently requested scope.
 */
export class HydrationCoordinator {
  private generation = 0
  private current: StorageScope | null = null
  private state: HydrationStatus = 'idle'

  get status(): HydrationStatus {
    return this.state
  }

  /** The scope whose data is currently considered authoritative, if any. */
  get activeScope(): StorageScope | null {
    return this.current
  }

  /** Runs `load` for `scope` and applies its value only if no newer request has started. */
  async hydrate<T>(
    scope: StorageScope,
    load: (signal: AbortSignal) => Promise<T>,
    apply: (value: T) => void,
  ): Promise<HydrationOutcome<T>> {
    const generation = ++this.generation
    this.current = scope
    this.state = 'loading'

    const controller = new AbortController()

    try {
      const value = await load(controller.signal)
      if (!this.isCurrent(generation)) return { status: 'superseded' }
      apply(value)
      this.state = 'ready'
      return { status: 'applied', value }
    } catch (error) {
      if (!this.isCurrent(generation)) return { status: 'superseded' }
      this.state = 'error'
      return { status: 'failed', error }
    } finally {
      controller.abort()
    }
  }

  /** True when `generation` is still the newest request. */
  isCurrent(generation: number): boolean {
    return generation === this.generation
  }

  /** Current generation; pass it through a multi-step pipeline to stay consistent. */
  get token(): number {
    return this.generation
  }

  /** Invalidates any in-flight hydration, e.g. on logout or server change. */
  invalidate(): void {
    this.generation++
    this.current = null
    this.state = 'idle'
  }
}
