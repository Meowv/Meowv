import type { DesktopItemType } from '@/domain/desktop';

/**
 * 桌面拖拽的碰撞解析。
 *
 * 移植自 `Desktop.tsx` 的 `createFolderAwareCollision()`（719–860 行）。
 * 原实现使用 dnd-kit 的 `closestCenter` 再过滤/防抖；这里直接接收原始候选并施加同样两重保护，
 * 行为不变，同时把代码变成可测试的类，而不是模块级可变全局状态。
 * 防抖的意义：没有它，拖动图标的中心一旦更靠近邻居，顺序就会交换，
 * 用户永远无法在文件夹上停留足够久以放入其中。
 */

/** 文件夹/链接目标需要更长稳定时间，才能完成悬停合并。 */
export const SORT_DEBOUNCE_FOLDER_MS = 300;

/** 普通图标目标只需抑制快速移动时的网格抖动。 */
export const SORT_DEBOUNCE_ICON_MS = 60;

/** 距离门限，按被拖项较大边的倍数计算。 */
export const COLLISION_DISTANCE_COEFFICIENT = 1.5;

export const PAGE_DROP_PREFIX = '__page-drop-';
export const FOLDER_DROP_OUT_ID = '__folder-drop-out';

/**
 * 屏幕空间矩形。
 *
 * 刻意与 `FlipRect` 同形（left/top/width/height），而不是 `DOMRect`：
 * 两种矩形可直接互换，拖拽层与 FLIP 层无需转换，测试也能手工构造。
 */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 中心距离搜索返回的一个候选。 */
export interface CollisionCandidate {
  id: string;
  /** 中心距离（CSS 像素）。 */
  distance: number;
}

interface ResolveContext {
  /** 被拖元素的实时矩形。 */
  activeRect: Rect | null;
  /** 被拖项的类型。 */
  draggedType: DesktopItemType | null;
  /** 查询候选 id 的类型；未知（如放置区）时返回 null。 */
  lookupType: (id: string) => DesktopItemType | null;
  /** 注入的时钟，使防抖在测试中可确定。 */
  now: number;
}

/** 必须始终可达的非图标放置区。 */
export function isSpecialZone(id: string): boolean {
  return id.startsWith(PAGE_DROP_PREFIX) || id === FOLDER_DROP_OUT_ID;
}

/** 较小矩形的面积重叠比例，用于文件夹合并检测。 */
export function overlapRatio(a: Rect | null, b: Rect | null): number {
  if (!a || !b) return 0;

  const left = Math.max(a.left, b.left);
  const right = Math.min(a.left + a.width, b.left + b.width);
  const top = Math.max(a.top, b.top);
  const bottom = Math.min(a.top + a.height, b.top + b.height);

  if (left >= right || top >= bottom) return 0;

  const overlapArea = (right - left) * (bottom - top);
  const smallerArea = Math.min(a.width * a.height, b.width * b.height);
  return smallerArea > 0 ? overlapArea / smallerArea : 0;
}

/** 被拖图标至少覆盖文件夹的这一比例才会触发合并。 */
export const FOLDER_OVERLAP_THRESHOLD = 0.5;

export class CollisionEngine {
  private stableId: string | null = null;
  private pendingId: string | null = null;
  private pendingSince = 0;

  /** 清除全部防抖状态；拖拽开始、结束和取消时调用。 */
  reset(): void {
    this.stableId = null;
    this.pendingId = null;
    this.pendingSince = 0;
  }

  /** 当前被接受的目标，供测试与中断后恢复使用。 */
  get stableTarget(): string | null {
    return this.stableId;
  }

  /**
   * 过滤并防抖原始候选。
   *
   * 处理顺序与原实现一致：
   *   1. 先分离特殊区域（分页放置区、文件夹拖出区）——它们绕过距离门限与防抖；
   *   2. 丢弃距离超过被拖元素 `1.5 × max(width, height)` 的候选；
   *   3. 附近无候选时继续上报上一个稳定目标，避免抖动；
   *   4. 最近候选变化时按目标类型启动防抖，期间仍上报旧目标。
   */
  resolve(candidates: CollisionCandidate[], context: ResolveContext): CollisionCandidate[] {
    if (candidates.length === 0) {
      this.reset();
      return [];
    }

    const special = candidates.filter((candidate) => isSpecialZone(candidate.id));
    const withSpecial = (result: CollisionCandidate[]): CollisionCandidate[] => {
      if (special.length === 0) return result;
      const normal = result.filter((candidate) => !isSpecialZone(candidate.id));
      // 特殊区域只是兜底：真实图标始终优先。
      return normal.length === 0 ? special : [...normal, ...special];
    };

    const activeRect = context.activeRect;
    if (!activeRect) return candidates;

    const iconSize = Math.max(activeRect.width, activeRect.height);
    const threshold = iconSize * COLLISION_DISTANCE_COEFFICIENT;

    const close = candidates.filter((candidate) => {
      if (isSpecialZone(candidate.id)) return false;
      return candidate.distance <= threshold;
    });

    if (close.length === 0) {
      if (special.length > 0) return special;
      if (this.stableId !== null) {
        const kept = candidates.find((candidate) => candidate.id === this.stableId);
        return withSpecial(kept ? [kept] : []);
      }
      return withSpecial([]);
    }

    const top = close[0]!;

    if (top.id === this.stableId) {
      this.pendingId = null;
      return withSpecial(close);
    }

    if (top.id !== this.pendingId) {
      this.pendingId = top.id;
      this.pendingSince = context.now;
      if (this.stableId !== null) {
        const kept = candidates.find((candidate) => candidate.id === this.stableId);
        return withSpecial(kept ? [kept] : close);
      }
      return withSpecial(close);
    }

    // 被拖的文件夹与组件总是使用快速防抖：它们不会合并，
    // 没必要让重排手感变黏。
    const draggingFolder = context.draggedType === 'folder';
    const draggingWidget = context.draggedType === 'widget';
    const targetType = context.lookupType(top.id);
    const targetIsFolderOrLink =
      !draggingFolder && !draggingWidget && (targetType === 'folder' || targetType === 'link');
    const debounceMs = targetIsFolderOrLink ? SORT_DEBOUNCE_FOLDER_MS : SORT_DEBOUNCE_ICON_MS;

    if (context.now - this.pendingSince >= debounceMs) {
      this.stableId = top.id;
      this.pendingId = null;
      return withSpecial(close);
    }

    if (this.stableId !== null) {
      const kept = candidates.find((candidate) => candidate.id === this.stableId);
      return withSpecial(kept ? [kept] : close);
    }
    return withSpecial(close);
  }
}

/** 两个矩形的中心距离。供负责搜索的拖拽层使用。 */
export function centreDistance(a: Rect, b: Rect): number {
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  const bx = b.left + b.width / 2;
  const by = b.top + b.height / 2;
  return Math.hypot(ax - bx, ay - by);
}

/** 查找最近的 `limit` 个候选，按距离升序。 */
export function nearestCandidates(
  activeRect: Rect,
  targets: ReadonlyArray<{ id: string; rect: Rect }>,
  limit = 8,
): CollisionCandidate[] {
  return targets
    .map((target) => ({ id: target.id, distance: centreDistance(activeRect, target.rect) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}
