export interface ViewportSize {
  width: number;
  height: number;
}

export interface ViewportAnchor extends ViewportSize {
  left: number;
  top: number;
}

function keepWithin(start: number, length: number, size: number): number {
  const inset = Math.min(16, size / 4);
  if (length > size - inset * 2) return (size - length) / 2 - start;
  return start < inset ? inset - start : Math.min(0, size - inset - start - length);
}

export function resizeTranslation(
  previous: ViewportSize,
  next: ViewportSize,
  anchor?: ViewportAnchor,
): { dx: number; dy: number } {
  if (anchor) {
    return {
      dx: keepWithin(anchor.left, anchor.width, next.width),
      dy: keepWithin(anchor.top, anchor.height, next.height),
    };
  }
  // 未选中节点时，保留原视口中心对应的画布位置。
  return {
    dx: previous.width ? (next.width - previous.width) / 2 : 0,
    dy: previous.height ? (next.height - previous.height) / 2 : 0,
  };
}
