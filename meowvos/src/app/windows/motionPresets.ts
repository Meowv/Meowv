/** MeowvOS 动效参数，按 Dock 与窗口之间的操作距离统一调节。 */
export const motionPresets = {
  easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
  dock: {
    bounce: 450,
    bounceHeight: 0.45,
    radius: 2.5,
    follow: 35,
    release: 42,
  },
  window: {
    genie: 420,
    genieHandoff: 48,
    minimize: 260,
    restore: 280,
    resize: 280,
  },
} as const;

export function dockWeight(distance: number, radius: number): number {
  return radius > 0 && Math.abs(distance) < radius
    ? (1 + Math.cos((Math.PI * distance) / radius)) / 2
    : 0;
}

export function followMotion(
  current: number,
  target: number,
  elapsed: number,
  timeConstant: number,
): number {
  return current + (target - current) * (1 - Math.exp(-elapsed / timeConstant));
}

/** Offset of a logical point as the surrounding Dock slots grow. */
export function dockExpansionAt(
  centers: readonly number[],
  extras: readonly number[],
  width: number,
  x: number,
): number {
  if (!centers.length) return 0;
  const growth = extras.reduce((total, extra) => total + extra, 0);
  let left = -width / 2;
  let displacement = -growth / 2;
  let consumed = displacement;
  for (const [index, center] of centers.entries()) {
    const extra = extras[index] ?? 0;
    const centerShift = consumed + extra / 2;
    if (x <= center) {
      const fraction = Math.max(0, (x - left) / (center - left));
      return displacement + (centerShift - displacement) * fraction;
    }
    left = center;
    displacement = centerShift;
    consumed += extra;
  }
  const fraction = Math.min(1, (x - left) / (width / 2 - left));
  return displacement + (growth / 2 - displacement) * fraction;
}

export function dockBounceFrames(height: number): Keyframe[] {
  return Array.from({ length: 31 }, (_, index) => {
    const progress = index / 30;
    const y = -4 * height * progress * (1 - progress);
    return { transform: `translate3d(0, ${y}px, 0)`, offset: progress };
  });
}
