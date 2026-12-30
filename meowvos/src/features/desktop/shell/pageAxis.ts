import type { DesktopScrollDirection } from '@/domain/desktop';

/**
 * 分页轴的纯计算：把横向实现里写死的 X 轴换算抽出来，
 * 让轨道、指针、滚轮与键盘共用同一套方向判断。
 */

export interface PageExtent {
  width: number;
  height: number;
}

export function isHorizontalDirection(direction: DesktopScrollDirection): boolean {
  return direction === 'horizontal';
}

/** 当前轴上单页占据的距离。分页步长只取这一项，不能用整条轨道的滚动高度。 */
export function pageExtentOf(extent: PageExtent, direction: DesktopScrollDirection): number {
  return isHorizontalDirection(direction) ? extent.width : extent.height;
}

/** 把屏幕位移拆成「分页轴」与「交叉轴」两个分量。 */
export function axisDelta(
  dx: number,
  dy: number,
  direction: DesktopScrollDirection,
): { primary: number; cross: number } {
  return isHorizontalDirection(direction) ? { primary: dx, cross: dy } : { primary: dy, cross: dx };
}

/** 归一化 `WheelEvent.deltaMode`：行按 16px 估算，页按实测分页步长。 */
export function normalizeWheelDelta(delta: number, deltaMode: number, pageExtent: number): number {
  if (deltaMode === 1) return delta * 16;
  if (deltaMode === 2) return delta * Math.max(1, pageExtent);
  return delta;
}

/** 元素在给定滚动方向上是否还有可消费的距离。 */
export function canScrollY(
  element: { scrollTop: number; scrollHeight: number; clientHeight: number },
  delta: number,
): boolean {
  const epsilon = 1;
  const bottom = Math.max(0, element.scrollHeight - element.clientHeight);
  return delta < 0
    ? element.scrollTop > epsilon
    : delta > 0 && element.scrollTop < bottom - epsilon;
}
