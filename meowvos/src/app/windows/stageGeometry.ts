import type { CSSProperties } from 'vue';
import { centredRect, type Viewport, type WindowRect } from '@/shared/windows/geometry';

export const STAGE_GAP = 12;

export function stageGeometry(viewport: Viewport, bottomInset: number, menuBarInset = 0) {
  const { width, height } = viewport;
  const railWidth = Math.max(66, Math.min(210, Math.round(width * (width < 640 ? 0.19 : 0.145))));
  const top = Math.max(width < 640 ? 58 : 72, menuBarInset + 24);
  const usableHeight = Math.max(1, height - top - bottomInset - 14);
  const rail = { x: width < 640 ? 5 : 12, y: top, width: railWidth, height: usableHeight };
  const left = width < 480 ? 6 : rail.x + rail.width + (width < 640 ? 8 : 24);
  const right = width >= 1100 ? Math.min(105, railWidth - 12) : 10;
  return {
    rail,
    cardHeight: Math.max(44, Math.min(100, Math.round(railWidth * 0.7))),
    workspace: { x: left, y: top, width: Math.max(80, width - left - right), height: usableHeight },
  };
}

export type StageGeometry = ReturnType<typeof stageGeometry>;

function fitWindow(rect: WindowRect, area: WindowRect): WindowRect {
  const width = Math.min(area.width, Math.max(Math.min(360, area.width), rect.width));
  const height = Math.min(area.height, Math.max(Math.min(280, area.height), rect.height));
  const center = centredRect(width, height, area);
  return { ...center, x: area.x + center.x, y: area.y + center.y };
}

export function stageWindowRects(
  rects: readonly WindowRect[],
  workspace: WindowRect,
): WindowRect[] {
  if (rects.length === 1) return [fitWindow(rects[0]!, workspace)];
  if (rects.length === 0) return [];
  const columns = workspace.width >= 690 ? Math.min(2, rects.length) : 1;
  const rows = Math.ceil(rects.length / columns);
  if (workspace.height / rows < 225) {
    // Preserve usable window bodies for larger groups by cascading them instead of shrinking every window.
    const inset = Math.min(42, Math.round(workspace.width * 0.13));
    const distance = inset / Math.max(1, rects.length - 1);
    const area = { ...workspace, width: workspace.width - inset, height: workspace.height - inset };
    return rects.map((rect, index) =>
      fitWindow(rect, { ...area, x: area.x + index * distance, y: area.y + index * distance }),
    );
  }
  const width = (workspace.width - STAGE_GAP * (columns - 1)) / columns;
  const height = (workspace.height - STAGE_GAP * (rows - 1)) / rows;
  return rects.map((rect, index) =>
    fitWindow(rect, {
      x: workspace.x + (index % columns) * (width + STAGE_GAP),
      y: workspace.y + Math.floor(index / columns) * (height + STAGE_GAP),
      width,
      height,
    }),
  );
}

export function stageGroupRect(rects: readonly WindowRect[]): WindowRect {
  const x = Math.min(...rects.map((rect) => rect.x));
  const y = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x, y, width: right - x, height: bottom - y };
}

export interface StageSlot extends WindowRect {
  rowTop: number;
  rowHeight: number;
}

export function stageThumbnailSlots(
  bounds: readonly WindowRect[],
  geometry: StageGeometry,
  scrollTop: number,
): StageSlot[] {
  const { rail } = geometry;
  const maxWidth = Math.max(40, rail.width - 34);
  const maxHeight = Math.min(240, rail.height * 0.4);
  const sizes = bounds.map((group) => {
    const scale = Math.min(maxWidth / group.width, maxHeight / group.height);
    return { width: group.width * scale, height: group.height * scale };
  });
  const rowGap = 28;
  const badgeSpace = 32;
  const total =
    sizes.reduce((sum, size) => sum + size.height + badgeSpace, 0) +
    Math.max(0, sizes.length - 1) * rowGap;
  let y = rail.y + Math.max(16, (rail.height - total) / 2) - scrollTop;
  return sizes.map((size) => {
    const rowTop = y;
    const rowHeight = size.height + badgeSpace;
    y += rowHeight + rowGap;
    return { x: rail.x + 26, y: rowTop + 12, ...size, rowTop, rowHeight };
  });
}

export function stageThumbnailStyle(
  rect: WindowRect,
  group: WindowRect,
  slot: WindowRect,
  shown: boolean,
  emphasized: boolean,
): CSSProperties {
  const centerX = group.x + group.width / 2;
  const centerY = group.y + group.height / 2;
  const x = slot.x + slot.width / 2 - centerX - (shown ? 0 : slot.width + 30);
  const y = slot.y + slot.height / 2 - centerY;
  const scale =
    Math.min(slot.width / group.width, slot.height / group.height) * (emphasized ? 1.045 : 1);
  const tilt = emphasized ? 'rotateY(0deg) rotateZ(0deg)' : 'rotateY(22deg) rotateZ(0.7deg)';
  return {
    transformOrigin: `${centerX - rect.x}px ${centerY - rect.y}px`,
    transform: `translate3d(${x}px, ${y}px, 0) perspective(550px) ${tilt} scale(${scale})`,
    opacity: shown ? 1 : 0,
    pointerEvents: 'none',
  };
}
