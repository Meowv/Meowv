import { computed, readonly, ref } from 'vue';

/** 提示类型：普通提示、成功、警告、错误。 */
export type ToastKind = 'info' | 'success' | 'warning' | 'error';

/** 提示上的可选操作（例如“重试”）；点击后关闭提示并执行。 */
export interface ToastAction {
  label: string;
  run: () => void;
}

/** 提示结束的原因：自动消失、手动关闭、执行动作、被同键替换、队列被清空。 */
export type ToastDismissReason = 'timeout' | 'close' | 'action' | 'replaced' | 'cleared';

export interface ToastOptions {
  kind?: ToastKind;
  action?: ToastAction;
  /**
   * 去重键。持续状态（健康检查、同步失败等）用它复用同一条提示，
   * 状态恢复时通过 dismissToastKey 撤掉。
   */
  key?: string;
  /** 覆盖自动消失时间，单位毫秒。等待显示的提示不计时。 */
  duration?: number;
  /** 插到队列最前面，保证需要用户决策的提示不会被已有提示挡住。 */
  priority?: boolean;
  /** 提示结束时调用一次；等待确认的提示用它把“没点动作”折算成取消。 */
  onDismiss?: (reason: ToastDismissReason) => void;
}

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  action?: ToastAction;
  duration: number;
  key?: string;
  onDismiss?: (reason: ToastDismissReason) => void;
}

type PauseReason = 'hover' | 'focus';

interface ToastClock {
  remaining: number;
  pauses: Set<PauseReason>;
  startedAt?: number;
  timer?: ReturnType<typeof setTimeout>;
}

const VISIBLE_LIMIT = 4;
const DEFAULT_DURATIONS: Record<ToastKind, number> = {
  info: 2800,
  success: 2800,
  warning: 4500,
  error: 5000,
};
const ACTION_DURATION = 6500;
/** 等待用户决策的提示留出比普通动作更长的时间，超时视为取消。 */
const CONFIRM_DURATION = 8000;

export const overlaysLocked = ref(false);
const items = ref<ToastItem[]>([]);
const clocks = new Map<number, ToastClock>();
let nextId = 1;

/** 组件读取用的只读提示队列，按到达顺序最多显示四条。 */
export const toastItems = readonly(
  computed(() => (overlaysLocked.value ? [] : items.value.slice(0, VISIBLE_LIMIT))),
);

function stopClock(clock: ToastClock): void {
  clearTimeout(clock.timer);
  clock.timer = undefined;
  clock.startedAt = undefined;
}

function startVisibleClocks(): void {
  const visible = new Set(toastItems.value.map((item) => item.id));
  for (const [id, clock] of clocks) {
    if (visible.has(id)) continue;
    if (clock.startedAt !== undefined)
      clock.remaining = Math.max(0, clock.remaining - Math.max(0, Date.now() - clock.startedAt));
    stopClock(clock);
    clock.pauses.clear();
  }
  for (const { id } of toastItems.value) {
    const clock = clocks.get(id);
    if (!clock || clock.timer !== undefined || clock.pauses.size > 0) continue;
    clock.startedAt = Date.now();
    clock.timer = setTimeout(() => dismissToast(id, 'timeout'), clock.remaining);
  }
}

export function lockOverlays(locked: boolean) {
  overlaysLocked.value = locked;
  if (locked) {
    for (const item of [...items.value]) if (item.onDismiss) dismissToast(item.id);
  }
  startVisibleClocks();
}

/** 显示一条提示；返回提示 id，可用于提前关闭。 */
export function showToast(message: string, options: ToastOptions = {}): number {
  const { kind = 'info', action, key, duration, priority, onDismiss } = options;
  const lifetime = duration ?? (action ? ACTION_DURATION : DEFAULT_DURATIONS[kind]);
  const existing = key === undefined ? undefined : items.value.find((item) => item.key === key);

  if (existing) {
    existing.onDismiss?.('replaced');
    Object.assign(existing, { message, kind, action, duration: lifetime, onDismiss });
    const clock = clocks.get(existing.id)!;
    stopClock(clock);
    clock.remaining = lifetime;
    startVisibleClocks();
    return existing.id;
  }

  const id = nextId++;
  const item: ToastItem = { id, kind, message, action, duration: lifetime, key, onDismiss };
  clocks.set(id, { remaining: lifetime, pauses: new Set() });
  if (priority) items.value.unshift(item);
  else items.value.push(item);
  startVisibleClocks();
  return id;
}

export function pauseToast(id: number, reason: PauseReason): void {
  const clock = clocks.get(id);
  if (!clock) return;
  clock.pauses.add(reason);
  if (clock.startedAt !== undefined) {
    const elapsed = Math.max(0, Date.now() - clock.startedAt);
    clock.remaining = Math.max(0, clock.remaining - elapsed);
    stopClock(clock);
  }
}

export function resumeToast(id: number, reason: PauseReason): void {
  if (clocks.get(id)?.pauses.delete(reason)) startVisibleClocks();
}

/** 关闭指定提示，或撤销尚未显示的提示。 */
export function dismissToast(id: number, reason: ToastDismissReason = 'close'): void {
  const clock = clocks.get(id);
  if (!clock) return;
  stopClock(clock);
  clocks.delete(id);
  const index = items.value.findIndex((item) => item.id === id);
  if (index !== -1) {
    const [removed] = items.value.splice(index, 1);
    removed?.onDismiss?.(reason);
  }
  startVisibleClocks();
}

/** 按去重键关闭提示（状态恢复时用）。 */
export function dismissToastKey(key: string): void {
  const item = items.value.find((entry) => entry.key === key);
  if (item) dismissToast(item.id);
}

/** 清空所有提示。 */
export function clearToasts(): void {
  for (const clock of clocks.values()) stopClock(clock);
  clocks.clear();
  const removed = items.value.splice(0, items.value.length);
  for (const item of removed) item.onDismiss?.('cleared');
}

export interface ConfirmToastOptions {
  message: string;
  /** 动作按钮文案；点它才代表确认。 */
  confirmLabel: string;
  /**
   * 操作标识。同一个操作重复触发传相同 key，后到的会替换先前的确认提示；
   * 不同操作使用不同 key 才能同时保留。
   */
  key: string;
  kind?: ToastKind;
  /** 超时视为取消；默认 8000ms。 */
  duration?: number;
}

/**
 * 用右上角提示代替模态确认。
 *
 * 动作按钮返回 true；自动消失、手动关闭、被同一 key 的新确认替换都返回 false。
 * 不同 key 的确认提示可以同时存在，互不取消。
 */
export function confirmToast({
  message,
  confirmLabel,
  key,
  kind = 'warning',
  duration = CONFIRM_DURATION,
}: ConfirmToastOptions): Promise<boolean> {
  if (overlaysLocked.value) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const settle = (confirmed: boolean): void => {
      if (settled) return;
      settled = true;
      resolve(confirmed);
    };
    showToast(message, {
      kind,
      key,
      duration,
      priority: true,
      action: { label: confirmLabel, run: () => settle(true) },
      onDismiss: (reason) => {
        if (reason !== 'action') settle(false);
      },
    });
  });
}
