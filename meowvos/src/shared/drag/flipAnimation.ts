/**
 * 网格重排的 FLIP 动画。
 *
 * First → Last → Invert → Play：重排看起来应是图标滑动而非瞬移；
 * 原实现通过 dnd-kit 外的 `FlipManager` 辅助类做到这一点。
 *
 * 两个必须处理正确的细节：
 *
 *   1. **不与拖拽变换叠加。** 被拖元素已被拖拽预览位移，再动画它的 transform 会飞离光标。
 *      调用方在快照中排除被拖 id，`play()` 也拒绝对带 `data-dragging` 的元素播放。
 *   2. **可打断。** 第一次动画未结束时可能开始第二次拖拽。
 *      新动画开始前必须取消旧动画，否则 transform 会累积。
 */

export interface FlipRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface FlipDelta {
  x: number;
  y: number;
  /** 新旧尺寸之比；未变化时为 1。 */
  scaleX: number;
  scaleY: number;
}

/** 纯逆变换数学；独立出来以便脱离 DOM 测试。 */
export function computeFlipDelta(first: FlipRect, last: FlipRect): FlipDelta {
  const scaleX = first.width > 0 && last.width > 0 ? last.width / first.width : 1;
  const scaleY = first.height > 0 && last.height > 0 ? last.height / first.height : 1;

  return {
    // 先按左上角差值平移，再围绕中心撤销缩放，
    // 避免视觉尺寸变化把元素横向推移。
    x: first.left - last.left,
    y: first.top - last.top,
    scaleX,
    scaleY,
  };
}

/** 位移过小、不值得播放动画时为 true。 */
export function isNegligible(delta: FlipDelta, thresholdPx = 0.5): boolean {
  return (
    Math.abs(delta.x) < thresholdPx &&
    Math.abs(delta.y) < thresholdPx &&
    Math.abs(delta.scaleX - 1) < 0.01 &&
    Math.abs(delta.scaleY - 1) < 0.01
  );
}

interface FlipOptions {
  durationMs?: number;
  /** 与原实现 `transform 250ms cubic-bezier(.25,1,.5,1)` 一致。 */
  easing?: string;
  /** 遵循 `prefers-reduced-motion`。 */
  reducedMotion?: () => boolean;
}

const DEFAULT_DURATION = 250;
const DEFAULT_EASING = 'cubic-bezier(0.25, 1, 0.5, 1)';

export class FlipManager {
  private first = new Map<string, FlipRect>();
  private animations = new Map<string, Animation>();

  private readonly duration: number;
  private readonly easing: string;
  private readonly reducedMotion: () => boolean;

  constructor(options: FlipOptions = {}) {
    this.duration = options.durationMs ?? DEFAULT_DURATION;
    this.easing = options.easing ?? DEFAULT_EASING;
    this.reducedMotion =
      options.reducedMotion ??
      (() =>
        typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  get hasSnapshot(): boolean {
    return this.first.size > 0;
  }

  /**
   * 记录当前几何。**必须在修改布局之前**调用。
   *
   * `exclude` 应包含被拖项 id：它的矩形已被拖拽预览偏移，不是合法的“First”状态。
   */
  snapshot(entries: Iterable<readonly [string, FlipRect]>, exclude?: ReadonlySet<string>): void {
    // 上一次重排可能仍在动画。把插值中的 transform 当作“First”会让下一次 FLIP 跳跃；
    // 先取消，保证每个矩形都是元素真实的网格位置。
    this.cancelRunning();
    this.first.clear();
    for (const [key, rect] of entries) {
      if (exclude?.has(key)) continue;
      this.first.set(key, rect);
    }
  }

  /** 丢弃快照且不播放动画（拖拽取消时使用）。 */
  clear(): void {
    this.first.clear();
    this.cancelRunning();
  }

  /** 取消进行中的动画；播放新动画前调用。 */
  cancelRunning(): void {
    for (const animation of this.animations.values()) {
      animation.cancel();
    }
    this.animations.clear();
  }

  /**
   * 测量新几何并播放逆变换。
   *
   * @param resolve 重渲染后把项 id 映射到其元素。
   * @returns 实际播放动画的元素数量。
   */
  play(resolve: (key: string) => HTMLElement | null): number {
    const snapshot = this.first;
    this.first = new Map();

    if (snapshot.size === 0) return 0;
    if (this.reducedMotion()) return 0;

    this.cancelRunning();

    let animated = 0;

    for (const [key, before] of snapshot) {
      const element = resolve(key);
      if (!element) continue;
      // 逐元素检查而非检查 `Element.prototype`：jsdom 与部分内嵌 WebView 没有 Web Animations API，
      // 直接检测即将使用的对象更安全，也便于测试。
      if (typeof element.animate !== 'function') continue;
      // 被拖元素已由拖拽层变换，再动画它会造成双重位移。
      if (element.hasAttribute('data-dragging')) continue;

      const box = element.getBoundingClientRect();
      const after: FlipRect = {
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
      };
      const delta = computeFlipDelta(before, after);
      if (isNegligible(delta)) continue;

      const from = `translate3d(${delta.x}px, ${delta.y}px, 0) scale(${delta.scaleX}, ${delta.scaleY})`;
      const animation = element.animate(
        [{ transform: from }, { transform: 'translate3d(0, 0, 0) scale(1, 1)' }],
        {
          duration: this.duration,
          easing: this.easing,
          composite: 'replace',
          fill: 'none',
        },
      );

      this.animations.set(key, animation);
      animation.addEventListener('finish', () => this.animations.delete(key), { once: true });
      animation.addEventListener('cancel', () => this.animations.delete(key), { once: true });
      animated += 1;
    }

    return animated;
  }
}

/** 把 DOMRect 读取为上文使用的普通对象。 */
export function toFlipRect(rect: DOMRect): FlipRect {
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}
