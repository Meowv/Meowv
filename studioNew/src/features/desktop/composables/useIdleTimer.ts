import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

/**
 * Fires `onIdle` after a period without user activity.
 *
 * Ported from `hooks/useIdleTimer.ts`:
 *   • listens to mouse, keyboard, touch, scroll and wheel
 *   • throttles resets to at most once per second, so a mousemove storm does not thrash timers
 *   • pauses while disabled (the lock screen is already up)
 *
 * The last-activity timestamp is exposed so the lock screen can show a countdown and so a test can
 * assert the throttle instead of waiting five minutes.
 */

const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel'] as const
const THROTTLE_MS = 1000

export interface IdleTimerOptions {
  /** Idle timeout in milliseconds. Defaults to 5 minutes, the original default. */
  timeoutMs?: Ref<number> | number
  /** Set false to pause (e.g. already locked). */
  enabled?: Ref<boolean> | boolean
}

export function useIdleTimer(onIdle: () => void, options: IdleTimerOptions = {}) {
  const timeoutRef = options.timeoutMs ?? 5 * 60 * 1000
  const enabledRef = options.enabled ?? true

  const read = <T>(value: Ref<T> | T): T => (typeof value === 'object' && value !== null && 'value' in value ? value.value : (value as T))

  const lastActivityAt = ref(Date.now())
  let timer: ReturnType<typeof setTimeout> | null = null
  let mounted = false

  function clear(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function schedule(): void {
    clear()
    if (!read(enabledRef)) return
    timer = setTimeout(() => {
      timer = null
      onIdle()
    }, read(timeoutRef))
  }

  function markActivity(now = Date.now()): void {
    lastActivityAt.value = now
    schedule()
  }

  function handleActivity(): void {
    const now = Date.now()
    // Throttle: high-frequency events only reset the timer once per second.
    if (now - lastActivityAt.value < THROTTLE_MS) return
    markActivity(now)
  }

  function start(): void {
    if (mounted) return
    mounted = true
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, handleActivity, { passive: true })
    }
    schedule()
  }

  function stop(): void {
    if (!mounted) return
    mounted = false
    for (const event of ACTIVITY_EVENTS) {
      window.removeEventListener(event, handleActivity)
    }
    clear()
  }

  onMounted(start)
  onBeforeUnmount(stop)

  if (typeof watch === 'function') {
    watch(
      () => read(enabledRef),
      (enabled) => {
        if (enabled) markActivity()
        else clear()
      },
    )
    watch(
      () => read(timeoutRef),
      () => schedule(),
    )
  }

  return { lastActivityAt, markActivity, pause: clear, resume: schedule, start, stop }
}
