// @vitest-environment node
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { expect, it } from 'vitest';
import { makeCanvasState, type Note } from '@/domain/note';
import { exportNotes, prepareNotesImport, readNotesBackup } from './backup';

const id = '12345678-0000-4000-8000-000000000001';
const imageId = '12345678-0000-4000-8000-000000000002';
const note: Note = {
  id,
  content: `# 便笺\n![](attachment:${imageId})`,
  color: 'blue',
  revision: 3,
  lastEditedAt: 49,
  createdAt: 40,
  updatedAt: 49,
};

it('round-trips a ZIP with attachments and preserves the current note on a conflicting import', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l0sAAAAASUVORK5CYII=',
    'base64',
  );
  const blob = new Blob([new Uint8Array(png)], { type: 'image/png' });
  const snapshot = {
    notes: [note],
    canvas: [{ ...makeCanvasState(id, 0), x: 220, pinned: true }],
    attachments: [
      { id: imageId, noteId: id, mimeType: blob.type, size: blob.size, blob, createdAt: 48 },
    ],
    preferences: { view: 'masonry', color: 'blue' } as const,
  };
  const archive = await exportNotes(snapshot);
  const result = await readNotesBackup(archive);
  expect(result).toMatchObject({
    notes: [note],
    canvas: snapshot.canvas,
    preferences: snapshot.preferences,
  });
  expect(new Uint8Array(await result.attachments[0]!.blob.arrayBuffer())).toEqual(
    new Uint8Array(png),
  );
  const merged = prepareNotesImport(result, snapshot);
  expect(merged.notes[0]!.id).not.toBe(id);
  expect(merged.attachments[0]!.id).not.toBe(imageId);
  expect(merged.notes[0]!.content).toContain(merged.attachments[0]!.id);
  expect(merged.attachments[0]!.noteId).toBe(merged.notes[0]!.id);
  expect(merged.preferences).toBeUndefined();
});

it('rejects invalid archive paths and references before they reach the store', async () => {
  const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
  await writer.add('../stickies.json', new TextReader('{}'));
  await expect(readNotesBackup(await writer.close())).rejects.toThrow();
  const missing = await exportNotes({ notes: [note], attachments: [], canvas: [] });
  await expect(readNotesBackup(missing)).rejects.toThrow('Unknown attachment reference');
});
