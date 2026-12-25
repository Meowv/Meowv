// @vitest-environment node
import { it, expect } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { buildPdf } from '../modules/pdf/pages';
import { createGifAnimationEncoder } from '../modules/image/gif';
it('exports copied vector pages in edited order without mutating sources', async () => {
  const a = await PDFDocument.create(),
    b = await PDFDocument.create();
  a.addPage([100, 200]);
  a.addPage([120, 240]);
  b.addPage([310, 410]);
  b.addPage([320, 420]).setRotation(degrees(90));
  const result = await buildPdf(
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 1, 90],
      [1, 1, 0],
    ].map(([source, index, angle], id) => ({ source, index, angle, id })),
    [a, b],
    (p) => p.id,
  );
  const copy = await PDFDocument.load(await result.arrayBuffer());
  expect(copy.getPages().map((p) => [p.getWidth(), p.getRotation().angle])).toEqual([
    [310, 0],
    [120, 0],
    [120, 90],
    [320, 90],
  ]);
  expect(a.getPage(1).getRotation().angle).toBe(0);
});
it('encodes GIF frames and stops on cancellation', async () => {
  const frame = { width: 1, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255]) };
  const task = new AbortController();
  const gif = createGifAnimationEncoder({ ...frame, signal: task.signal });
  gif.addFrame(frame);
  gif.addFrame(frame);
  const data = await gif.finish().arrayBuffer();
  expect(new TextDecoder().decode(data.slice(0, 6))).toBe('GIF89a');
  expect(new Uint8Array(data).at(-1)).toBe(59);
  const cancelled = createGifAnimationEncoder({ ...frame, signal: task.signal });
  task.abort();
  expect(() => cancelled.addFrame(frame)).toThrow();
});
