import type { DesktopPosition } from '@/domain/desktop';
import {
  getSlotCollisions,
  isSlotWithinBounds,
  samePosition,
  slotsOverlap,
  type GridSlot,
} from './placement';

const SEARCH_RADIUS = 6;
const MAX_CASCADE_DEPTH = 4;
const MAX_SEARCH_STATES = 512;
const MAX_ADDED_ROWS = 4;

export interface ReflowRequest {
  slots: ReadonlyMap<string, GridSlot>;
  sourceId: string;
  position: DesktopPosition;
  columns: number;
}

export type ReflowResult =
  | { valid: true; slots: ReadonlyMap<string, GridSlot>; movedIds: string[]; target: GridSlot }
  | { valid: false; reason: 'out-of-bounds' | 'no-space' | 'search-limit' | 'invalid-source' };

function visitCells(slot: GridSlot, columns: number, visit: (cell: number) => void): void {
  for (let row = slot.row; row < slot.row + slot.rows; row++) {
    for (let col = slot.col; col < slot.col + slot.cols; col++) visit(row * columns + col);
  }
}

export function validatePageSlots(slots: ReadonlyMap<string, GridSlot>, columns: number): boolean {
  const occupied = new Set<number>();
  for (const slot of slots.values()) {
    if (!isSlotWithinBounds(slot, columns)) return false;
    let overlaps = false;
    visitCells(slot, columns, (cell) => {
      if (occupied.has(cell)) overlaps = true;
      occupied.add(cell);
    });
    if (overlaps) return false;
  }
  return true;
}

const distance = (a: DesktopPosition, b: DesktopPosition) =>
  Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
const bottom = (slot: GridSlot) => slot.row + slot.rows;
const order = (a: GridSlot, b: GridSlot) => a.row - b.row || a.col - b.col;
const area = (slot: GridSlot) => slot.cols * slot.rows;

export function resolveReflow({ slots, sourceId, position, columns }: ReflowRequest): ReflowResult {
  const originalSource = slots.get(sourceId);
  if (!originalSource || !validatePageSlots(slots, columns))
    return { valid: false, reason: 'invalid-source' };
  const source: GridSlot = originalSource;
  const target = { ...source, col: position.col, row: position.row };
  if (!isSlotWithinBounds(target, columns)) return { valid: false, reason: 'out-of-bounds' };
  if (samePosition(source, target)) return { valid: true, slots, movedIds: [], target };

  const collided = getSlotCollisions(target, slots, sourceId).sort((a, b) =>
    order(slots.get(a)!, slots.get(b)!),
  );
  const placed = new Map(slots);
  placed.set(sourceId, target);
  if (!collided.length) return { valid: true, slots: placed, movedIds: [sourceId], target };

  const delta = { col: target.col - source.col, row: target.row - source.row };
  if (collided.length === 1) {
    const id = collided[0]!;
    const swapped = { ...slots.get(id)!, col: source.col, row: source.row };
    if (isSlotWithinBounds(swapped, columns) && !getSlotCollisions(swapped, placed, id).length) {
      placed.set(id, swapped);
      return { valid: true, slots: placed, movedIds: [sourceId, id], target };
    }
  }

  const occupied = new Map<number, string>();
  const pending = new Map(collided.map((id) => [id, 0]));
  const moved = new Set<string>();
  let originalBottom = bottom(target);
  for (const slot of slots.values()) originalBottom = Math.max(originalBottom, bottom(slot));

  function put(id: string, slot: GridSlot): void {
    placed.set(id, slot);
    visitCells(slot, columns, (cell) => occupied.set(cell, id));
  }

  function take(id: string): GridSlot {
    const slot = placed.get(id)!;
    placed.delete(id);
    visitCells(slot, columns, (cell) => occupied.delete(cell));
    return slot;
  }

  for (const [id, slot] of placed) {
    if (pending.has(id)) placed.delete(id);
    else put(id, slot);
  }

  type Candidate = { slot: GridSlot; cost: number; inSource: boolean };
  const candidates = new Map<string, Candidate[]>();
  function choices(id: string) {
    const existing = candidates.get(id);
    if (existing) return existing;
    const start = slots.get(id)!;
    const preferred = { col: start.col - delta.col, row: start.row - delta.row };
    const list: Candidate[] = [];
    const add = (col: number, row: number, inSource: boolean) => {
      const slot = { ...start, col, row };
      if (
        !isSlotWithinBounds(slot, columns) ||
        slotsOverlap(slot, target) ||
        bottom(slot) > originalBottom + MAX_ADDED_ROWS
      )
        return;
      const projection =
        (col - start.col) * Math.sign(delta.col) + (row - start.row) * Math.sign(delta.row);
      const directionPenalty = Math.max(0, -projection);
      list.push({ slot, inSource, cost: distance(slot, start) * 20 + directionPenalty });
    };
    const fitsSource = (col: number, row: number) =>
      col >= source.col &&
      row >= source.row &&
      col + start.cols <= source.col + source.cols &&
      row + start.rows <= bottom(source);
    for (let row = source.row; row + start.rows <= bottom(source); row++) {
      for (let col = source.col; col + start.cols <= source.col + source.cols; col++)
        add(col, row, true);
    }
    for (let dy = -SEARCH_RADIUS; dy <= SEARCH_RADIUS; dy++) {
      const extent = SEARCH_RADIUS - Math.abs(dy);
      for (let dx = -extent; dx <= extent; dx++) {
        const col = start.col + dx;
        const row = start.row + dy;
        if (!fitsSource(col, row)) add(col, row, false);
      }
    }
    list.sort(
      (a, b) =>
        Number(b.inSource) - Number(a.inSource) ||
        (a.inSource && b.inSource
          ? distance(a.slot, preferred) - distance(b.slot, preferred)
          : 0) ||
        a.cost - b.cost ||
        order(a.slot, b.slot),
    );
    candidates.set(id, list);
    return list;
  }

  let best: { score: number; result: ReflowResult } | undefined;
  let exhausted = false;
  let remaining = MAX_SEARCH_STATES;

  function search(
    cost: number,
    lastRow: number,
    stage: 'source' | 'nearby' | 'cascade' | 'extend',
    floor: number,
  ): void {
    if (remaining <= floor) {
      exhausted = true;
      return;
    }
    remaining--;
    const addedRows = Math.max(0, lastRow - originalBottom);
    const score = (moved.size + pending.size) * 1000 + cost + addedRows * 100;
    if (best && score >= best.score) return;
    if (!pending.size) {
      const ids = [...moved].sort((a, b) => order(slots.get(a)!, slots.get(b)!));
      let orderPenalty = 0;
      for (const [index, id] of ids.entries()) {
        for (let other = index + 1; other < ids.length; other++) {
          if (order(placed.get(id)!, placed.get(ids[other]!)!) > 0) orderPenalty += 25;
        }
      }
      const finalScore = score + orderPenalty;
      if (!best || finalScore < best.score) {
        best = {
          score: finalScore,
          result: { valid: true, slots: new Map(placed), movedIds: [sourceId, ...ids], target },
        };
      }
      return;
    }

    const [id, depth] = [...pending].sort(([a], [b]) => {
      const first = slots.get(a)!;
      const second = slots.get(b)!;
      return (
        area(second) - area(first) || choices(a).length - choices(b).length || order(first, second)
      );
    })[0]!;
    pending.delete(id);
    moved.add(id);
    for (const { slot, cost: moveCost, inSource } of choices(id)) {
      if (remaining <= floor) {
        exhausted = true;
        break;
      }
      if (
        (stage === 'source' && !inSource) ||
        (stage !== 'extend' && bottom(slot) > originalBottom)
      )
        continue;
      const blockers = new Set<string>();
      visitCells(slot, columns, (cell) => {
        const owner = occupied.get(cell);
        if (owner !== undefined) blockers.add(owner);
      });
      if (
        blockers.size &&
        ((stage !== 'cascade' && stage !== 'extend') ||
          depth >= MAX_CASCADE_DEPTH ||
          [...blockers].some((owner) => owner === sourceId || moved.has(owner)))
      )
        continue;

      const displaced = [...blockers].map((owner) => {
        pending.set(owner, depth + 1);
        return [owner, take(owner)] as const;
      });
      put(id, slot);
      search(cost + moveCost, Math.max(lastRow, bottom(slot)), stage, floor);
      take(id);
      for (const [owner, previous] of displaced) {
        pending.delete(owner);
        put(owner, previous);
      }
    }
    moved.delete(id);
    pending.set(id, depth);
  }

  // 每个阶段都留出后续搜索预算。成功后保留已找到的最低分合法布局。
  const stages = ['source', 'nearby', 'cascade', 'extend'] as const;
  for (const [index, stage] of stages.entries()) {
    search(
      0,
      originalBottom,
      stage,
      (stages.length - index - 1) * (MAX_SEARCH_STATES / stages.length),
    );
    if (best) return best.result;
  }
  return { valid: false, reason: exhausted ? 'search-limit' : 'no-space' };
}
