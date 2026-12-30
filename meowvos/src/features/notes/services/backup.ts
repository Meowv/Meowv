import {
  BlobReader,
  BlobWriter,
  TextReader,
  ZipReader,
  ZipWriter,
  type FileEntry,
} from '@zip.js/zip.js';
import {
  DEFAULT_NOTES_PREFERENCES,
  NOTE_LIMITS,
  isNoteColor,
  isNoteId,
  makeCanvasState,
  noteAttachmentIds,
  type Note,
  type NoteAttachment,
  type NoteCanvasState,
  type NotesPreferences,
} from '@/domain/note';
import type { NotesSnapshot } from './repository';

const MANIFEST = 'stickies.json';
const FORMAT = 'meowv-os-stickies';
const VERSION = 1;
const TYPES = new Set(['image/png', 'image/jpeg']);
const PATH = /^attachments\/([0-9a-f-]{36})$/;
const MAX_ENTRIES = 1 + NOTE_LIMITS.archiveNotes * NOTE_LIMITS.attachments;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid notes backup record');
  return value as Record<string, unknown>;
}
function numeric(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function noteFrom(value: unknown): Note {
  const { id, content, color, createdAt, updatedAt, lastEditedAt, revision, deletedAt } =
    record(value);
  if (
    !isNoteId(id) ||
    typeof content !== 'string' ||
    new TextEncoder().encode(content).length > NOTE_LIMITS.content ||
    !isNoteColor(color) ||
    !numeric(createdAt) ||
    !numeric(updatedAt) ||
    !numeric(lastEditedAt) ||
    !numeric(revision, 1) ||
    !Number.isSafeInteger(revision) ||
    (deletedAt !== undefined && !numeric(deletedAt, 1))
  )
    throw new Error('Invalid note');
  return { id, content, color, createdAt, updatedAt, lastEditedAt, revision, deletedAt };
}
function canvasFrom(value: unknown): NoteCanvasState {
  const { noteId, x, y, width, height, zIndex, collapsed, pinned, opacity } = record(value);
  if (
    !isNoteId(noteId) ||
    !numeric(x, 0, NOTE_LIMITS.canvasPosition) ||
    !numeric(y, 0, NOTE_LIMITS.canvasPosition) ||
    !numeric(width, 220, 4000) ||
    !numeric(height, 140, 4000) ||
    !numeric(zIndex) ||
    typeof collapsed !== 'boolean' ||
    typeof pinned !== 'boolean' ||
    !numeric(opacity, 0.35, 1)
  )
    throw new Error('Invalid note canvas');
  return { noteId, x, y, width, height, zIndex, collapsed, pinned, opacity };
}
function preferencesFrom(value: unknown): NotesPreferences {
  const { view, color } = record(value);
  if ((view !== 'canvas' && view !== 'masonry') || !isNoteColor(color))
    throw new Error('Invalid notes preferences');
  return { view, color };
}

function verifyImage(data: Uint8Array, type: string) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const valid = (width: number, height: number) =>
    width > 0 && height > 0 && width <= NOTE_LIMITS.imageSide && height <= NOTE_LIMITS.imageSide;
  if (type === 'image/png') {
    if (
      data.length >= 24 &&
      view.getUint32(0) === 0x89504e47 &&
      view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(12) === 0x49484452 &&
      valid(view.getUint32(16), view.getUint32(20))
    )
      return;
  } else if (type === 'image/jpeg' && data.length > 4 && view.getUint16(0) === 0xffd8) {
    let cursor = 2;
    while (cursor + 8 < data.length && data[cursor] === 0xff) {
      const marker = data[cursor + 1]!;
      const length = view.getUint16(cursor + 2);
      if (length < 2 || cursor + 2 + length > data.length) break;
      if (
        [0xc0, 0xc1, 0xc2, 0xc3].includes(marker) &&
        valid(view.getUint16(cursor + 7), view.getUint16(cursor + 5))
      )
        return;
      cursor += 2 + length;
    }
  }
  throw new Error('Invalid attachment image');
}

async function readEntry(entry: FileEntry, max: number): Promise<Uint8Array<ArrayBuffer>> {
  if (
    !Number.isSafeInteger(entry.uncompressedSize) ||
    entry.uncompressedSize < 0 ||
    entry.uncompressedSize > max
  )
    throw new Error('Invalid data size');
  const bytes = new Uint8Array(entry.uncompressedSize);
  let position = 0;
  await entry.getData(
    new WritableStream<Uint8Array>({
      write(chunk) {
        if (position + chunk.length > bytes.length)
          throw new Error('File expands past its declared size');
        bytes.set(chunk, position);
        position += chunk.length;
      },
    }),
    { checkSignature: true },
  );
  if (position !== bytes.length) throw new Error('Invalid data length');
  return bytes;
}

export async function exportNotes(data: NotesSnapshot): Promise<Blob> {
  const references = new Map(data.notes.map((note) => [note.id, noteAttachmentIds(note.content)]));
  const attachments = data.attachments.filter((item) => references.get(item.noteId)?.has(item.id));
  const index = JSON.stringify({
    format: FORMAT,
    version: VERSION,
    notes: data.notes,
    canvas: data.canvas,
    preferences: data.preferences ?? DEFAULT_NOTES_PREFERENCES,
    attachments: attachments.map(({ blob: _, ...metadata }) => metadata),
  });
  if (
    data.notes.length > NOTE_LIMITS.archiveNotes ||
    attachments.reduce((sum, item) => sum + item.size, new TextEncoder().encode(index).length) >
      NOTE_LIMITS.archive
  )
    throw new Error('Notes backup exceeds the size limit');
  const writer = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false });
  try {
    await writer.add(MANIFEST, new TextReader(index));
    for (const item of attachments)
      await writer.add(`attachments/${item.id}`, new BlobReader(item.blob));
  } catch (error) {
    await writer.close().catch(() => undefined);
    throw error;
  }
  const blob = await writer.close();
  if (blob.size > NOTE_LIMITS.archive) throw new Error('Notes archive exceeds the size limit');
  return blob;
}

export async function readNotesBackup(file: Blob): Promise<NotesSnapshot> {
  if (file.size > NOTE_LIMITS.archive) throw new Error('Notes archive exceeds the size limit');
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    let total = 0;
    const entries = new Map<string, FileEntry>();
    for await (const item of reader.getEntriesGenerator()) {
      const path = PATH.exec(item.filename)?.[1];
      if (
        item.directory ||
        item.encrypted ||
        entries.has(item.filename) ||
        (item.filename !== MANIFEST && !isNoteId(path)) ||
        entries.size >= MAX_ENTRIES ||
        !numeric(item.uncompressedSize) ||
        (total += item.uncompressedSize) > NOTE_LIMITS.archive
      )
        throw new Error('Invalid notes archive entry');
      entries.set(item.filename, item);
    }
    const manifest = entries.get(MANIFEST);
    if (!manifest) throw new Error('Missing notes manifest');
    entries.delete(MANIFEST);
    const fileIndex = record(
      JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          await readEntry(manifest, NOTE_LIMITS.archive),
        ),
      ),
    );
    const { format, version, notes, canvas, attachments, preferences } = fileIndex;
    if (
      format !== FORMAT ||
      version !== VERSION ||
      !Array.isArray(notes) ||
      notes.length > NOTE_LIMITS.archiveNotes ||
      !Array.isArray(canvas) ||
      canvas.length > notes.length ||
      !Array.isArray(attachments) ||
      attachments.length !== entries.size
    )
      throw new Error('Invalid notes backup manifest');
    const parsed = notes.map(noteFrom);
    const byId = new Map(parsed.map((note) => [note.id, note]));
    if (byId.size !== parsed.length) throw new Error('Duplicate notes');
    const layout = canvas.map(canvasFrom);
    if (
      new Set(layout.map((item) => item.noteId)).size !== layout.length ||
      layout.some((item) => !byId.has(item.noteId))
    )
      throw new Error('Invalid layout references');
    const counts = new Map<string, number>();
    const images: NoteAttachment[] = [];
    const associations = new Map<string, string>();
    for (const item of attachments) {
      const { id, noteId, mimeType, size, createdAt } = record(item);
      if (
        !isNoteId(id) ||
        !isNoteId(noteId) ||
        typeof mimeType !== 'string' ||
        !TYPES.has(mimeType) ||
        !numeric(size, 1, NOTE_LIMITS.image) ||
        !numeric(createdAt) ||
        !byId.has(noteId) ||
        associations.has(id)
      )
        throw new Error('Invalid attachment metadata');
      const entry = entries.get(`attachments/${id}`);
      const count = (counts.get(noteId) ?? 0) + 1;
      counts.set(noteId, count);
      if (!entry || entry.uncompressedSize !== size || count > NOTE_LIMITS.attachments)
        throw new Error('Invalid attachment entry');
      const bytes = await readEntry(entry, NOTE_LIMITS.image);
      verifyImage(bytes, mimeType);
      const blob = new Blob([bytes], { type: mimeType });
      associations.set(id, noteId);
      images.push({ id, noteId, mimeType, size, blob, createdAt });
    }
    for (const note of parsed) {
      for (const id of noteAttachmentIds(note.content)) {
        if (associations.get(id) !== note.id) throw new Error('Unknown attachment reference');
      }
    }
    return {
      notes: parsed,
      canvas: layout,
      attachments: images,
      preferences: preferencesFrom(preferences),
    };
  } finally {
    await reader.close();
  }
}

export function prepareNotesImport(incoming: NotesSnapshot, current: NotesSnapshot): NotesSnapshot {
  const existing = new Set(current.notes.map((note) => note.id));
  const existingImages = new Set(current.attachments.map((item) => item.id));
  const notes = new Map(
    incoming.notes.map((note) => [note.id, existing.has(note.id) ? crypto.randomUUID() : note.id]),
  );
  const images = new Map(
    incoming.attachments.map((item) => [
      item.id,
      existing.has(item.noteId) || existingImages.has(item.id) ? crypto.randomUUID() : item.id,
    ]),
  );
  const states = new Map(incoming.canvas.map((state) => [state.noteId, state]));
  return {
    notes: incoming.notes.map((note) => ({
      ...note,
      id: notes.get(note.id)!,
      content: note.content.replace(/attachment:([0-9a-f-]{36})/g, (original, id: string) =>
        images.has(id) ? `attachment:${images.get(id)}` : original,
      ),
    })),
    canvas: incoming.notes.map((note, index) => ({
      ...(states.get(note.id) ?? makeCanvasState(note.id, index)),
      noteId: notes.get(note.id)!,
    })),
    attachments: incoming.attachments.map((item) => ({
      ...item,
      id: images.get(item.id)!,
      noteId: notes.get(item.noteId)!,
    })),
    preferences: current.notes.length ? undefined : incoming.preferences,
  };
}
