import { DESKTOP_LIMITS, isDesktopPosition, type DesktopPosition } from '@/domain/desktop';

/** 按 CSS Grid 的逐行自动放置顺序，从上一次放置的位置继续找空位。 */
export function createGridPlacement(columns: number) {
  const occupied = new Set<number>();
  let cursor = 0;

  function firstFit(cols: number, rows: number): number {
    let cell = cursor;
    while (true) {
      const column = cell % columns;
      if (column + cols > columns) {
        cell += columns - column;
        continue;
      }
      if (canReserve(cell, cols, rows)) return cell;
      cell++;
    }
  }

  function canReserve(cell: number, cols: number, rows: number): boolean {
    if ((cell % columns) + cols > columns) return false;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (occupied.has(cell + row * columns + col)) return false;
      }
    }
    return true;
  }

  function occupy(cell: number, cols: number, rows: number): void {
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) occupied.add(cell + row * columns + col);
    }
  }

  function place({ cols, rows }: { cols: number; rows: number }): number {
    const width = Math.min(cols, columns);
    cursor = firstFit(width, rows);
    occupy(cursor, width, rows);
    return cursor;
  }

  return {
    place,
    reserve(position: DesktopPosition, { cols, rows }: GridSpan): boolean {
      if (position.col >= columns) return false;
      const cell = position.row * columns + position.col;
      if (!canReserve(cell, cols, rows)) return false;
      occupy(cell, cols, rows);
      return true;
    },
    // 按曼哈顿距离逐圈找空位，只在恢复旧尺寸时使用。
    reserveNearest(origin: DesktopPosition, span: GridSpan): DesktopPosition | undefined {
      const col = Math.min(origin.col, columns - span.cols);
      if (col < 0) return;
      for (let distance = 0; distance <= DESKTOP_LIMITS.maxGridRow + columns; distance++) {
        for (
          let x = Math.max(0, col - distance);
          x <= Math.min(columns - span.cols, col + distance);
          x++
        ) {
          const dy = distance - Math.abs(x - col);
          for (const row of [origin.row + dy, origin.row - dy]) {
            const position = { col: x, row };
            if (isDesktopPosition(position) && this.reserve(position, span)) return position;
          }
        }
      }
    },
    nextIconCell: () => firstFit(1, 1),
    isOccupied: (cell: number) => occupied.has(cell),
  };
}

type GridSpan = { cols: number; rows: number };

export interface GridSlot extends DesktopPosition, GridSpan {}

export function positionAtCell(cell: number, columns: number): DesktopPosition {
  return { col: cell % columns, row: Math.floor(cell / columns) };
}

export function slotsOverlap(first: GridSlot, second: GridSlot): boolean {
  return (
    first.col < second.col + second.cols &&
    second.col < first.col + first.cols &&
    first.row < second.row + second.rows &&
    second.row < first.row + first.rows
  );
}

export function canDropInSlot(
  slot: GridSlot,
  columns: number,
  slots: ReadonlyMap<string, GridSlot>,
  ignoredId?: string,
): boolean {
  return (
    isSlotWithinBounds(slot, columns) && getSlotCollisions(slot, slots, ignoredId).length === 0
  );
}

export function isSlotWithinBounds(slot: GridSlot, columns: number): boolean {
  return (
    isDesktopPosition(slot) &&
    Number.isInteger(slot.cols) &&
    slot.cols > 0 &&
    Number.isInteger(slot.rows) &&
    slot.rows > 0 &&
    slot.col + slot.cols <= columns
  );
}

export function getSlotCollisions(
  slot: GridSlot,
  slots: ReadonlyMap<string, GridSlot>,
  ignoredId?: string,
): string[] {
  const collided: string[] = [];
  for (const [id, other] of slots) {
    if (id !== ignoredId && slotsOverlap(slot, other)) collided.push(id);
  }
  return collided;
}

export function samePosition(first: DesktopPosition | undefined, second: DesktopPosition): boolean {
  return first?.col === second.col && first.row === second.row;
}
