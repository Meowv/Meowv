import { isDesktopPosition, type DesktopItem } from '@/domain/desktop';
import { resolvePageSlots, samePosition, withPosition, type GridSlot } from './gridMetrics';

interface Connection {
  from: string;
  to: string;
  axis: 'col' | 'row';
  gap: number;
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Candidate {
  ids: Set<string>;
  axis: Connection['axis'];
  step: number;
}

const MAX_GROUP_MOVE = 6;
const MAX_ITERATIONS = 24;

function cellKey(col: number, row: number, columns: number): number {
  return row * columns + col;
}

function cellsOf(slot: GridSlot, columns: number): number[] {
  const cells: number[] = [];
  for (let row = slot.row; row < slot.row + slot.rows; row++) {
    for (let col = slot.col; col < slot.col + slot.cols; col++) {
      cells.push(cellKey(col, row, columns));
    }
  }
  return cells;
}

function occupancyOf(slots: ReadonlyMap<string, GridSlot>, columns: number): Map<number, string> {
  const cells = new Map<number, string>();
  for (const [id, slot] of slots) {
    for (const cell of cellsOf(slot, columns)) cells.set(cell, id);
  }
  return cells;
}

/** 仅识别有共同横/纵投影、且中间最多隔一格的矩形。 */
function connectionsOf(cells: ReadonlyMap<number, string>, columns: number): Connection[] {
  const pairs = new Map<string, Connection>();
  for (const [cell, from] of cells) {
    const col = cell % columns;
    for (const axis of ['col', 'row'] as const) {
      const stride = axis === 'col' ? 1 : columns;
      for (let offset = 1; offset <= 2; offset++) {
        if (axis === 'col' && col + offset >= columns) break;
        const to = cells.get(cell + stride * offset);
        if (!to) continue;
        if (to !== from) {
          const key = JSON.stringify([from, to, axis]);
          const gap = offset - 1;
          const previous = pairs.get(key);
          if (!previous || previous.gap > gap) pairs.set(key, { from, to, axis, gap });
        }
        break;
      }
    }
  }
  return [...pairs.values()];
}

function findRegions(ids: Iterable<string>, connections: readonly Connection[]): Set<string>[] {
  const neighbors = new Map<string, string[]>();
  for (const { from, to } of connections) {
    const next = neighbors.get(from) ?? [];
    const previous = neighbors.get(to) ?? [];
    next.push(to);
    previous.push(from);
    neighbors.set(from, next);
    neighbors.set(to, previous);
  }

  const visited = new Set<string>();
  const regions: Set<string>[] = [];
  for (const id of ids) {
    if (visited.has(id)) continue;
    const group = new Set([id]);
    const queue = [id];
    visited.add(id);
    for (const current of queue) {
      for (const neighbor of neighbors.get(current) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        group.add(neighbor);
        queue.push(neighbor);
      }
    }
    regions.push(group);
  }
  return regions;
}

function boundsOf(slots: Iterable<GridSlot>): Bounds {
  const bounds = { left: Infinity, top: Infinity, right: 0, bottom: 0 };
  for (const slot of slots) {
    bounds.left = Math.min(bounds.left, slot.col);
    bounds.top = Math.min(bounds.top, slot.row);
    bounds.right = Math.max(bounds.right, slot.col + slot.cols);
    bounds.bottom = Math.max(bounds.bottom, slot.row + slot.rows);
  }
  return bounds;
}

function quality(
  slots: ReadonlyMap<string, GridSlot>,
  cells: ReadonlyMap<number, string>,
  connections: readonly Connection[],
  columns: number,
): number {
  const bounds = boundsOf(slots.values());
  let score = -2 * (bounds.right - bounds.left) * (bounds.bottom - bounds.top);
  for (const { from, to, axis, gap } of connections) {
    const first = slots.get(from)!;
    const second = slots.get(to)!;
    const aligned =
      axis === 'col'
        ? first.row === second.row || first.row + first.rows === second.row + second.rows
        : first.col === second.col || first.col + first.cols === second.col + second.cols;
    score += gap === 0 ? 28 + (aligned ? 6 : 0) : 3;
  }
  for (const cell of cells.keys()) {
    if (cell % columns >= columns - 1) continue;
    const hole = cell + 1;
    if (
      hole % columns < columns - 1 &&
      !cells.has(hole) &&
      cells.has(hole + 1) &&
      cells.has(hole - columns) &&
      cells.has(hole + columns)
    )
      score -= 9;
  }
  return score;
}

function maxDistance(slot: GridSlot): number {
  const area = slot.cols * slot.rows;
  return area === 1 ? 3 : area <= 4 ? 2 : 1;
}

/** 尝试单项移动，也尝试把贴在它身后的连续项目一起带动。 */
function moveCandidates(connections: readonly Connection[], anchor: string): Candidate[] {
  const touching = new Map<string, Connection[]>();
  for (const edge of connections) {
    if (edge.gap !== 0) continue;
    for (const id of [edge.from, edge.to]) {
      const neighbors = touching.get(id) ?? [];
      neighbors.push(edge);
      touching.set(id, neighbors);
    }
  }

  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  for (const { from, to, axis, gap } of connections) {
    if (gap === 0) continue;
    for (const [start, step] of [
      [from, 1],
      [to, -1],
    ] as const) {
      if (start === anchor) continue;
      const ids = new Set([start]);
      function addCandidate(): void {
        const key = JSON.stringify([axis, step, [...ids].sort()]);
        if (seen.has(key)) return;
        seen.add(key);
        candidates.push({ ids: new Set(ids), axis, step });
      }
      addCandidate();
      for (const id of ids) {
        for (const edge of touching.get(id) ?? []) {
          const next = edge.from === id ? edge.to : edge.from;
          if (next === anchor || ids.has(next)) continue;
          if (edge.axis === axis && (step > 0 ? edge.to === next : edge.from === next)) continue;
          ids.add(next);
          if (ids.size >= MAX_GROUP_MOVE) break;
        }
        if (ids.size >= MAX_GROUP_MOVE) break;
      }
      if (ids.size > 1) addCandidate();
    }
  }
  return candidates;
}

function compactRegion(
  original: ReadonlyMap<string, GridSlot>,
  external: ReadonlyMap<number, string>,
  columns: number,
  limits: Bounds,
): ReadonlyMap<string, GridSlot> {
  let slots = new Map(original);
  let cells = occupancyOf(slots, columns);
  let connections = connectionsOf(cells, columns);
  if (!connections.some((edge) => edge.gap)) return original;

  // 大项优先作为锚点。同面积采用页面里稳定的既有顺序。
  let anchor = '';
  let largest = 0;
  for (const [id, slot] of original) {
    const area = slot.cols * slot.rows;
    if (area <= largest) continue;
    largest = area;
    anchor = id;
  }

  const originalOrder = connections;
  const budget = Math.max(8, Math.floor(4096 / original.size));
  const iterations = Math.min(MAX_ITERATIONS, budget);
  let currentQuality = quality(slots, cells, connections, columns);

  function bestMove(
    origin: ReadonlyMap<string, GridSlot>,
    order: readonly Connection[],
    bounds: Bounds,
  ):
    | {
        slots: Map<string, GridSlot>;
        cells: Map<number, string>;
        connections: Connection[];
        quality: number;
      }
    | undefined {
    let best: ReturnType<typeof bestMove>;
    let bestGain = 0;
    for (const { ids, axis, step } of moveCandidates(connections, anchor).slice(
      0,
      Math.min(96, budget),
    )) {
      const nextSlots = new Map(slots);
      const nextCells = new Map(cells);
      let movementCost = 0;
      let valid = true;
      for (const id of ids) {
        for (const cell of cellsOf(slots.get(id)!, columns)) nextCells.delete(cell);
      }
      for (const id of ids) {
        const slot = slots.get(id)!;
        const moved = { ...slot, [axis]: slot[axis] + step };
        const start = origin.get(id)!;
        const distance = Math.abs(moved.col - start.col) + Math.abs(moved.row - start.row);
        if (
          !isDesktopPosition(moved) ||
          distance > maxDistance(start) ||
          moved.col < bounds.left ||
          moved.row < bounds.top ||
          moved.col + moved.cols > bounds.right ||
          moved.row + moved.rows > bounds.bottom
        ) {
          valid = false;
          break;
        }
        for (const cell of cellsOf(moved, columns)) {
          const col = cell % columns;
          // 保留区域之间的留白，不让移动结果与其他区域产生新的邻接。
          if (
            nextCells.has(cell) ||
            external.has(cell) ||
            (col >= 1 && external.has(cell - 1)) ||
            (col >= 2 && external.has(cell - 2)) ||
            (col + 1 < columns && external.has(cell + 1)) ||
            (col + 2 < columns && external.has(cell + 2)) ||
            external.has(cell - columns) ||
            external.has(cell + columns) ||
            external.has(cell - 2 * columns) ||
            external.has(cell + 2 * columns)
          ) {
            valid = false;
            break;
          }
          nextCells.set(cell, id);
        }
        if (!valid) break;
        nextSlots.set(id, moved);
        movementCost += 2 + slot.cols * slot.rows + distance;
      }
      if (!valid) continue;
      if (
        order.some(({ from, to, axis: orderAxis }) => {
          const first = nextSlots.get(from)!;
          const second = nextSlots.get(to)!;
          return (
            first[orderAxis] + (orderAxis === 'col' ? first.cols : first.rows) > second[orderAxis]
          );
        })
      )
        continue;

      const nextConnections = connectionsOf(nextCells, columns);
      if (findRegions(nextSlots.keys(), nextConnections).length !== 1) continue;
      const nextQuality = quality(nextSlots, nextCells, nextConnections, columns);
      const gain = nextQuality - currentQuality - movementCost;
      if (gain <= bestGain) continue;
      bestGain = gain;
      best = {
        slots: nextSlots,
        cells: nextCells,
        connections: nextConnections,
        quality: nextQuality,
      };
    }
    return best;
  }

  for (let iteration = 0; iteration < iterations; iteration++) {
    const next = bestMove(original, originalOrder, limits);
    if (!next) break;
    slots = next.slots;
    cells = next.cells;
    connections = next.connections;
    currentQuality = next.quality;
  }

  // 按和下次执行相同的顺序重建连接，再验证结果已经稳定。
  cells = occupancyOf(slots, columns);
  connections = connectionsOf(cells, columns);
  return bestMove(slots, connections, boundsOf(slots.values())) ? original : slots;
}

function compactPage(
  ids: readonly string[],
  original: ReadonlyMap<string, GridSlot>,
  columns: number,
): Map<string, GridSlot> | undefined {
  const occupied = occupancyOf(original, columns);
  const groups = findRegions(ids, connectionsOf(occupied, columns));
  const final = new Map(original);
  let changed = false;

  for (const group of groups) {
    if (group.size < 2) continue;
    // 地图按照页面顺序建立，使锚点选择与扫描顺序无关。
    const region = new Map(ids.filter((id) => group.has(id)).map((id) => [id, original.get(id)!]));
    if ([...region.values()].some((slot) => !isDesktopPosition(slot))) continue;
    for (const slot of region.values())
      for (const cell of cellsOf(slot, columns)) occupied.delete(cell);
    const result = compactRegion(region, occupied, columns, boundsOf(region.values()));
    for (const [id, slot] of result) {
      for (const cell of cellsOf(slot, columns)) occupied.set(cell, id);
      if (!samePosition(original.get(id), slot)) changed = true;
      final.set(id, slot);
    }
  }

  return changed ? final : undefined;
}

/** 只整理原区域中的间隙，沿用项目顺序、尺寸及现有坐标格式。 */
export function tidyPage(items: readonly DesktopItem[], columns: number): DesktopItem[] {
  if (!Number.isInteger(columns) || columns <= 0 || items.length < 2) return [...items];
  const ids = items.map(({ id }) => id);
  const final = compactPage(ids, resolvePageSlots(items, columns), columns);
  if (!final || ![...final.values()].every(isDesktopPosition)) return [...items];
  // 其他区域移开后也可能露出候选位置。只有整页能一次稳定下来才应用。
  if (compactPage(ids, final, columns)) return [...items];
  return items.map((item) => withPosition(item, final.get(item.id)!));
}
