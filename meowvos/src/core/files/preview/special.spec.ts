import { it, expect } from 'vitest';
import { inspectPreview } from './index';
import { psdPixels } from './psd';

function grayscale(rle: boolean) {
  const data = new Uint8Array(40);
  data.set([56, 66, 80, 83, 0, 1]);
  const view = new DataView(data.buffer);
  view.setUint16(12, 1);
  view.setUint32(14, 1);
  view.setUint32(18, 2);
  view.setUint16(22, 8);
  view.setUint16(24, 1);
  view.setUint16(38, Number(rle));
  return Uint8Array.from([...data, ...(rle ? [0, 2, 255, 42] : [42, 42])]);
}
it.each([true, false])('reads only complete PSD composite rows (PackBits %s)', async (rle) => {
  const data = grayscale(rle);
  expect(psdPixels(data).rgba).toEqual(new Uint8ClampedArray([42, 42, 42, 255, 42, 42, 42, 255]));
  expect(() => psdPixels(data.slice(0, -1))).toThrow();
  new DataView(data.buffer).setUint32(18, 0xffffffff);
  expect(() => psdPixels(data)).toThrow(RangeError);
});
it.each(['tar', 'gz', 'tgz', '7z', 'rar', 'db', 'sqlite', 'doc', 'xls', 'ppt', 'mobi', 'azw3'])(
  'rejects renamed %s files',
  async (ext) => {
    expect(await inspectPreview(new File(['ordinary text'], 'sample.' + ext))).toMatchObject({
      kind: 'info',
    });
  },
);
it('checks SQLite page alignment and MIME before dispatch', async () => {
  const data = new Uint8Array(512);
  data.set(new TextEncoder().encode('SQLite format 3\0'));
  data[16] = 2;
  expect(await inspectPreview(new File([data], 'a.db'))).toMatchObject({
    kind: 'special',
    formatId: 'sqlite',
  });
  expect(await inspectPreview(new File([data], 'a.db', { type: 'text/html' }))).toMatchObject({
    kind: 'info',
  });
  data[16] = 4;
  expect(await inspectPreview(new File([data], 'a.db'))).toMatchObject({ kind: 'info' });
});
