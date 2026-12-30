import type { NoteCanvasState } from '@/domain/note';

export const COLLAPSED_HEIGHT = 34;

function height(note: NoteCanvasState) {
  return note.collapsed ? COLLAPSED_HEIGHT : note.height;
}

export function arrangeNotes(notes: readonly NoteCanvasState[], width: number): NoteCanvasState[] {
  const gap = 16;
  const right = Math.max(width - gap, 220 + gap);
  const widest = Math.max(220, ...notes.map((note) => note.width));
  const columns = new Array<number>(Math.ceil(Math.max(widest, right - gap) / gap) + 1).fill(gap);
  const pinned = notes.filter((note) => note.pinned);
  const ordered = notes
    .filter((note) => !note.pinned)
    .sort(
      (a, b) => a.y - b.y || a.x - b.x || a.zIndex - b.zIndex || a.noteId.localeCompare(b.noteId),
    );
  const result = [...pinned];
  let previousY = gap;
  let previousX = gap;

  for (const note of ordered) {
    const span = Math.ceil((note.width + gap) / gap);
    const maximumColumn = Math.max(0, Math.floor((right - gap - note.width) / gap));
    let placement = { x: gap, y: Infinity, column: 0 };
    for (let column = 0; column <= maximumColumn; column++) {
      const x = gap + column * gap;
      let y = Math.max(
        previousY + (x < previousX ? gap : 0),
        ...columns.slice(column, column + span),
      );
      const blocking = pinned
        .filter((item) => x < item.x + item.width + gap && x + note.width + gap > item.x)
        .sort((a, b) => a.y - b.y);
      for (const item of blocking) {
        if (y < item.y + height(item) + gap && y + height(note) + gap > item.y)
          y = item.y + height(item) + gap;
      }
      if (y < placement.y) placement = { x, y, column };
    }
    const { x, y, column } = placement;
    const bottom = y + height(note) + gap;
    columns.fill(bottom, column, column + span);
    previousX = x;
    previousY = y;
    result.push({ ...note, x, y });
  }
  return result;
}
