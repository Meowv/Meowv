import type { DesktopItemType } from '@/domain/desktop';

/**
 * 指针驱动的拖拽事务。
 *
 * 为什么不用 HTML5 DnD：原实现使用 @dnd-kit + Pointer Events，正是因为 HTML5 DnD
 * 无法表达“移动 8px 后激活”“长按 500ms 后激活”、自定义放置区，
 * 也无法保证拖拽预览在重渲染后仍然存在。本引擎复现该指针契约，避免退化。
 * 阈值取自原实现 `Desktop.tsx:1008-1014` 与 `:1153-1215`：
 *   • 鼠标：移动 8px 后激活（`activationConstraint: { distance: 8 }`）；
 *   • 触摸：长按 500ms 且漂移 ≤10px（`{ delay: 500, tolerance: 10 }`）；
 *   • 文件夹合并：被拖项需覆盖文件夹 ≥50% 并持续 500ms；
 *   • 未达到阈值的轻点仍然是点击。
 *
 * 引擎不依赖 DOM：调用方输入指针采样与矩形，通过回调得到结果。
 * 因此上述规则都能用假时钟做单元测试，这是诚实测试防抖逻辑的唯一方式。
 */

export const MOUSE_ACTIVATION_DISTANCE = 8;
export const TOUCH_ACTIVATION_DELAY_MS = 500;
export const TOUCH_ACTIVATION_TOLERANCE = 10;
export const FOLDER_MERGE_HOVER_MS = 500;

export type PointerKind = 'mouse' | 'touch' | 'pen';

export type DragPhase =
  /** 未按下。 */
  | 'idle'
  /** 指针已按下，但尚未达到激活阈值。 */
  | 'armed'
  /** 已激活，预览跟随指针。 */
  | 'dragging'
  /** 已接受有效放置目标。 */
  | 'targeting';

interface PointerSample {
  x: number;
  y: number;
  /** 拖拽开始后的毫秒数；由外部注入，便于测试控制时间。 */
  time: number;
}

export interface DragSubject {
  id: string;
  type: DesktopItemType;
  /** 起始位置。文件夹子项不能合并进文件夹。 */
  container: 'page' | 'folder' | 'dock';
}

interface DragTimers {
  setTimeout: (handler: () => void, ms: number) => number;
  clearTimeout: (handle: number) => void;
}

interface DragCallbacks {
  /** 已越过阈值，渲染预览。 */
  onStart?: (subject: DragSubject) => void;
  /** 阶段变化，用于光标/aria 状态。 */
  onPhaseChange?: (phase: DragPhase) => void;
  /** 接受的放置目标变化（图标 id、分页放置区、文件夹拖出区或 null）。 */
  onTargetChange?: (targetId: string | null) => void;
  /** 文件夹长按待触发；放下时应合并/插入而非重排。 */
  onMergeArm?: (folderId: string | null) => void;
  /** 指针在目标上释放。 */
  onCommit?: (targetId: string | null) => void;
  /** 中止：Esc、pointercancel、卸载或指针捕获丢失。 */
  onCancel?: (reason: DragCancelReason) => void;
}

export type DragCancelReason =
  'escape' | 'pointer-cancel' | 'unmount' | 'blur' | 'context-menu' | 'layout-change';

const defaultTimers: DragTimers = {
  setTimeout: (handler, ms) => globalThis.setTimeout(handler, ms) as unknown as number,
  clearTimeout: (handle) => globalThis.clearTimeout(handle),
};

export class DragEngine {
  private phase: DragPhase = 'idle';
  private subject: DragSubject | null = null;
  private origin: PointerSample | null = null;
  private candidateId: string | null = null;
  private acceptedId: string | null = null;
  private mergeTargetId: string | null = null;

  private activationTimer: number | null = null;
  private mergeTimer: number | null = null;
  /** 正在计时的文件夹悬停。不同于 `mergeTargetId`（已触发）。 */
  private mergePendingId: string | null = null;

  constructor(
    private readonly callbacks: DragCallbacks = {},
    private readonly timers: DragTimers = defaultTimers,
  ) {}

  get currentPhase(): DragPhase {
    return this.phase;
  }

  get activeSubject(): DragSubject | null {
    return this.subject;
  }

  /** 当前接受的放置目标 id，或 null。 */
  get target(): string | null {
    return this.acceptedId;
  }

  /** 已由长按触发合并的文件夹，或 null。 */
  get mergeTarget(): string | null {
    return this.mergeTargetId;
  }

  /** 指针移动距离是否足以判定为拖拽而非点击。 */
  get isDragging(): boolean {
    return this.phase === 'dragging' || this.phase === 'targeting';
  }

  /**
   * 指针在可拖拽项上按下。
   *
   * 鼠标按距离激活，触摸/触控笔按计时激活。已有手势时忽略第二次按下，
   * 而不是吞掉第一次，避免多出的手指把拖拽变成孤儿状态。
   */
  begin(subject: DragSubject, sample: PointerSample, kind: PointerKind): void {
    if (this.phase !== 'idle') return;

    this.subject = subject;
    this.origin = sample;
    this.candidateId = null;
    this.acceptedId = null;
    this.mergeTargetId = null;
    this.setPhase('armed');

    if (kind === 'touch' || kind === 'pen') {
      this.activationTimer = this.timers.setTimeout(() => {
        this.activationTimer = null;
        // 容差在 `move` 中检查；走到这里说明手指没有移动。
        this.activate();
      }, TOUCH_ACTIVATION_DELAY_MS);
    }
  }

  /**
   * 键盘拿起：立即在焦点项激活，并以该槽位为初始目标。
   * 指针阈值不适用；方向键改为移动 `candidateId`。
   */
  beginKeyboard(subject: DragSubject): void {
    if (this.phase !== 'idle') return;

    this.subject = subject;
    this.origin = null;
    this.candidateId = subject.id;
    this.acceptedId = subject.id;
    this.mergeTargetId = null;
    this.setPhase('armed');
    this.activate();
    this.setPhase('targeting');
    this.callbacks.onTargetChange?.(subject.id);
  }

  /** 指针移动。若引擎将其作为拖拽消费则返回 true。 */
  move(sample: PointerSample): boolean {
    if (this.phase === 'idle' || !this.subject || !this.origin) return false;

    if (this.phase === 'armed') {
      const dx = sample.x - this.origin.x;
      const dy = sample.y - this.origin.y;
      const distance = Math.hypot(dx, dy);

      if (this.activationTimer !== null) {
        // 触摸：移出容差圆即取消待触发的长按，使手势可以转为滚动而非拖拽。
        if (distance > TOUCH_ACTIVATION_TOLERANCE) {
          this.clearActivationTimer();
          this.reset();
        }
        return false;
      }

      if (distance < MOUSE_ACTIVATION_DISTANCE) return false;
      this.activate();
    }

    return this.isDragging;
  }

  /** 指针释放。有接受目标则提交，否则取消。 */
  end(): void {
    if (this.phase === 'idle') return;

    this.clearActivationTimer();
    try {
      if (this.isDragging) this.callbacks.onCommit?.(this.acceptedId);
    } finally {
      this.clearMergeTimer();
      this.reset();
    }
  }

  /** 中止手势并上报原因。 */
  cancel(reason: DragCancelReason): void {
    if (this.phase === 'idle') return;

    const wasDragging = this.isDragging;
    this.clearActivationTimer();
    this.clearMergeTimer();
    this.reset();

    if (wasDragging) {
      this.callbacks.onCancel?.(reason);
    }
  }

  /**
   * 上报当前解析出的放置目标（来自碰撞引擎）。
   *
   * 文件夹合并触发与目标接受是两件事：目标决定**顺序**，合并触发决定**包含关系**。
   * 混为一谈会让快速划过时把图标掉进文件夹，这正是原实现的问题。
   */
  setCandidate(
    targetId: string | null,
    targetType: DesktopItemType | null,
    overlapAllowsMerge = true,
  ): void {
    if (!this.isDragging) return;

    const normalised = targetId ?? null;
    const changed = normalised !== this.candidateId;
    this.candidateId = normalised;

    // 只有文件夹与链接可以成为合并目标：文件夹表示“放入”，链接表示“新建包含两者的文件夹”。
    // 组件与作为源的文件夹不参与合并（与原实现一致）。
    const dragType = this.subject?.type;
    const mergeEligible =
      normalised !== null &&
      (targetType === 'folder' || targetType === 'link') &&
      dragType !== null &&
      dragType !== 'widget' &&
      dragType !== 'folder';
    const mergeEligibleFromPage = this.subject?.container === 'page';
    const canArmMerge = mergeEligible && mergeEligibleFromPage && overlapAllowsMerge;

    if (canArmMerge) {
      if (this.mergeTargetId !== normalised) this.startMergeTimer(normalised);
    } else {
      this.clearMergeTimer();
    }

    if (changed) {
      this.acceptedId = normalised;
      this.setPhase(normalised === null ? 'dragging' : 'targeting');
      this.callbacks.onTargetChange?.(normalised);
    }
  }

  /** 指针离开又重新进入同一文件夹时，重新启动悬停计时。 */
  clearMergeArm(): void {
    this.clearMergeTimer();
  }

  private activate(): void {
    if (!this.subject) return;
    this.setPhase('dragging');
    this.callbacks.onStart?.(this.subject);
  }

  private startMergeTimer(folderId: string): void {
    // 不要重启进行中的计时。pointermove 每秒触发数十次且反复上报同一候选；
    // 没有这个守卫，每次上报都会重置计时器，文件夹永远无法触发（端到端悬停测试发现）。
    if (this.mergePendingId === folderId || this.mergeTargetId === folderId) return;

    this.clearMergeTimer();
    this.mergePendingId = folderId;
    this.mergeTimer = this.timers.setTimeout(() => {
      this.mergeTimer = null;
      this.mergeTargetId = folderId;
      this.callbacks.onMergeArm?.(folderId);
    }, FOLDER_MERGE_HOVER_MS);
  }

  private clearMergeTimer(): void {
    if (this.mergeTimer !== null) {
      this.timers.clearTimeout(this.mergeTimer);
      this.mergeTimer = null;
    }
    this.mergePendingId = null;
    if (this.mergeTargetId !== null) {
      this.mergeTargetId = null;
      this.callbacks.onMergeArm?.(null);
    }
  }

  private clearActivationTimer(): void {
    if (this.activationTimer !== null) {
      this.timers.clearTimeout(this.activationTimer);
      this.activationTimer = null;
    }
  }

  private setPhase(phase: DragPhase): void {
    if (this.phase === phase) return;
    this.phase = phase;
    this.callbacks.onPhaseChange?.(phase);
  }

  private reset(): void {
    this.subject = null;
    this.origin = null;
    this.candidateId = null;
    this.acceptedId = null;
    this.setPhase('idle');
  }
}
