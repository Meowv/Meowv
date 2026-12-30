export const NOTE_COLORS = [
  'yellow',
  'orange',
  'red',
  'pink',
  'purple',
  'indigo',
  'blue',
  'teal',
  'green',
  'gray',
  'cream',
  'brown',
] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export interface Note {
  id: string;
  content: string;
  color: NoteColor;
  createdAt: number;
  updatedAt: number;
  lastEditedAt: number;
  deletedAt?: number;
  revision: number;
}

export interface NoteCanvasState {
  noteId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  collapsed: boolean;
  pinned: boolean;
  opacity: number;
}

export interface NoteAttachment {
  id: string;
  noteId: string;
  mimeType: string;
  size: number;
  blob: Blob;
  createdAt: number;
}

export interface NotesPreferences {
  view: 'canvas' | 'masonry';
  color: NoteColor;
}

export const NOTE_LIMITS = {
  originals: 20 * 1024 * 1024,
  image: 1024 * 1024,
  imageSide: 1920,
  attachments: 20,
  trashAge: 30 * 24 * 60 * 60 * 1000,
  archive: 64 * 1024 * 1024,
  archiveNotes: 1000,
  canvasPosition: 8_000_000,
  content: 2 * 1024 * 1024,
} as const;

export function isNoteId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
  );
}

export function isNoteColor(value: unknown): value is NoteColor {
  return NOTE_COLORS.some((color) => color === value);
}

export function makeCanvasState(noteId: string, index: number): NoteCanvasState {
  return {
    noteId,
    x: 16 + (index % 8) * 25,
    y: 16 + (index % 8) * 25,
    width: 300,
    height: 240,
    zIndex: index + 1,
    collapsed: false,
    pinned: false,
    opacity: 1,
  };
}

export const DEFAULT_NOTES_PREFERENCES: NotesPreferences = { view: 'masonry', color: 'yellow' };

const headingMarkup = /^\s*(?:(?:#{1,6}|>|[-+*]|\d+[.)])\s+|\[[ xX]\]\s*)+/;

export function withoutNoteImages(content: string): string {
  return content
    .replace(/!\[[^\]\n]*\]\([^\n]*?\)/g, '')
    .replace(/!\[([^\]\n]*)\]\[[^\]\n]*\]/g, '');
}

export function noteText(content: string): string {
  return withoutNoteImages(content)
    .replace(/\[([^\]\n]+)\]\([^\n]*?\)/g, '$1')
    .replace(/attachment:[\da-f-]+/gi, '');
}

export function compactNoteText(content: string): string {
  return noteText(content)
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*([-+*]|\d+[.)])\s+\[([ xX])\]\s+/, (_match, _bullet, check: string) =>
          check === ' ' ? '☐ ' : '☑ ',
        )
        .replace(headingMarkup, '')
        .replace(
          /\*{1,3}([^*]+)\*{1,3}|~~([^~]+)~~|`([^`]+)`/g,
          (_match, a: string, b: string, c: string) => a ?? b ?? c,
        ),
    )
    .join('\n')
    .trim();
}

export function noteAttachmentIds(content: string): Set<string> {
  return new Set(
    Array.from(
      content.matchAll(/!\[[^\]\n]*\]\(attachment:([0-9a-f-]{36})\)/g),
      (result) => result[1]!,
    ).filter(isNoteId),
  );
}

export function noteSummary(content: string): { title: string; body: string } {
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (/^\s*(?:`{3,}|~{3,})/.test(line)) continue;
    const title = noteText(line)
      .replace(headingMarkup, '')
      .replace(/[*~`]/g, '')
      .replace(/(^|\W)_+|_+(?=\W|$)/g, '$1')
      .trim();
    if (!title || /^([-_=\s]{3,}|`{3,}.*|~{3,}.*)$/.test(title)) continue;
    const segments = Array.from(new Intl.Segmenter().segment(title), (item) => item.segment);
    const display = segments.length > 56 ? segments.slice(0, 55).join('') + '…' : title;
    // A first-line list item or fenced block still carries meaning in the preview.
    const keep =
      /^\s*(?:[-+*]|\d+[.)]|>)\s/.test(line) ||
      /(?<!!)\[[^\]]+\]\([^)]*\)/.test(line) ||
      lines.slice(0, index).some((previous) => /^\s*(?:`{3,}|~{3,})/.test(previous));
    const next = lines[index + 1];
    const headingEnd = next && /^\s*(?:=+|-+)\s*$/.test(next) ? index + 2 : index + 1;
    const images = line.match(/!\[[^\]\n]*\]\([^\n]*?\)/g) ?? [];
    return {
      title: display,
      body: keep
        ? content
        : [...lines.slice(0, index), ...images, ...lines.slice(headingEnd)].join('\n').trimStart(),
    };
  }
  return { title: '', body: content };
}
