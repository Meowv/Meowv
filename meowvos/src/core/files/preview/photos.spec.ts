import { it, expect } from 'vitest';
import { inspectPreview } from './index';
import { tiffPixels } from './tiffPixels';

function tiff(little = true, compression = 1) {
  const bytes = new Uint8Array(128);
  bytes.set(little ? [73, 73, 42, 0] : [77, 77, 0, 42]);
  const v = new DataView(bytes.buffer);
  v.setUint32(4, 8, little);
  v.setUint16(8, 9, little);
  const tags = [
    [256, 2],
    [257, 1],
    [258, 8],
    [259, compression],
    [262, 1],
    [273, 124],
    [277, 1],
    [278, 1],
    [279, compression === 1 ? 2 : 3],
  ];
  tags.forEach(([key, value], i) => {
    const pos = 10 + 12 * i;
    v.setUint16(pos, key, little);
    v.setUint16(pos + 2, 3, little);
    v.setUint32(pos + 4, 1, little);
    v.setUint16(pos + 8, value, little);
  });
  bytes.set(compression === 1 ? [30, 224] : [1, 30, 224], 124);
  return bytes;
}
it.each([
  [true, 1],
  [false, 1],
  [true, 32773],
] as const)(
  'checks and renders grayscale TIFF little=%s compression=%s',
  async (little, compression) => {
    const data = tiff(little, compression);
    expect(await inspectPreview(new File([data], 'scan.tif'))).toMatchObject({
      kind: 'image',
      width: 2,
      height: 1,
    });
    expect([...tiffPixels(data).rgba]).toEqual([30, 30, 30, 255, 224, 224, 224, 255]);
  },
);
it('checks first directory dimensions, truncation and multipage flag', async () => {
  const data = tiff();
  data[118] = 1;
  expect(await inspectPreview(new File([data], 'scan.tiff'))).toMatchObject({
    kind: 'image',
    animated: true,
  });
  new DataView(data.buffer).setUint16(18, 14000, true);
  expect(await inspectPreview(new File([data], 'scan.tiff'))).toEqual({
    kind: 'info',
    reason: 'limit',
  });
  expect(await inspectPreview(new File([data.slice(0, 40)], 'scan.tiff'))).toMatchObject({
    kind: 'info',
  });
});
it.each(['heic', 'heif', 'tiff', 'epub', 'cbz', 'odt', 'ods', 'odp'])(
  'rejects renamed text as %s',
  async (ext) => {
    expect(await inspectPreview(new File(['hello'], 'test.' + ext))).toMatchObject({
      kind: 'info',
    });
  },
);
