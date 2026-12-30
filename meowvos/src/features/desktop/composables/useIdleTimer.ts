import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';

/**
 * 一段时间无用户活动后触发 `onIdle`。
 *
 * 移植自 `hooks/useIdleTimer.ts`：
 *   • 监听鼠标、键盘、触摸、滚动和滚轮；
 *   • 重置最多每秒一次，避免密集 mousemove 反复重建计时器；
 *   • 禁用时暂停（例如锁屏已经显示）。
 *
 * 暴露最后活动时间，便于锁屏显示倒计时，也让测试断言节流而不必等五分钟。
 */

const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'scroll',
  'wheel',
] as const;
const THROTTLE_MS = 1000;

interface IdleTimerOptions {
  /** 空闲超时（毫秒）。默认 5 分钟，与原实现一致。 */
  timeoutMs?: Ref<number> | number;
  /** 设为 false 可暂停（如已锁定）。 */
  enabled?: Ref<boolean> | boolean;
}

export function useIdleTimer(onIdle: () => void, options: IdleTimerOptions = {}) {
  const timeoutRef = options.timeoutMs ?? 5 * 60 * 1000;
  const enabledRef = options.enabled ?? true;

  const read = <T>(value: Ref<T> | T): T =>
    typeof value === 'object' && value !== null && 'value' in value ? value.value : (value as T);

  const lastActivityAt = ref(Date.now());
  let timer: ReturnType<typeof setTimeout> | null = null;
  let mounted = false;

  function clear(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedule(): void {
    clear();
    if (!read(enabledRef)) return;
    timer = setTimeout(() => {
      timer = null;
      onIdle();
    }, read(timeoutRef));
  }

  function markActivity(now = Date.now()): void {
    lastActivityAt.value = now;
    schedule();
  }

  function handleActivity(): void {
    const now = Date.now();
    // 节流：高频事件每秒最多重置一次计时器。
    if (now - lastActivityAt.value < THROTTLE_MS) return;
    markActivity(now);
  }

  function start(): void {
    if (mounted) return;
    mounted = true;
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, handleActivity, { passive: true });
    }
    schedule();
  }

  function stop(): void {
    if (!mounted) return;
    mounted = false;
    for (const event of ACTIVITY_EVENTS) {
      window.removeEventListener(event, handleActivity);
    }
    clear();
  }

  onMounted(start);
  onBeforeUnmount(stop);

  if (typeof watch === 'function') {
    watch(
      () => read(enabledRef),
      (enabled) => {
        if (enabled) markActivity();
        else clear();
      },
    );
    watch(
      () => read(timeoutRef),
      () => schedule(),
    );
  }

  return { lastActivityAt, markActivity, pause: clear, resume: schedule, start, stop };
}
