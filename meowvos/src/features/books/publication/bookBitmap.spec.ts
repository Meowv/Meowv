import { expect, it, vi, afterEach } from 'vitest';
import { bookBitmap } from './bookBitmap';
afterEach(() => {
  vi.unstubAllGlobals();
});
function picture(width: number, height: number) {
  const bytes = new Uint8Array(54);
  bytes.set([66, 77]);
  const data = new DataView(bytes.buffer);
  data.setUint32(14, 40, true);
  data.setUint32(18, width, true);
  data.setUint32(22, height, true);
  return new Blob([bytes], { type: 'image/bmp' });
}
it('rejects huge headers before allocating a bitmap', async () => {
  const decode = vi.fn();
  vi.stubGlobal('createImageBitmap', decode);
  await expect(bookBitmap(picture(10000, 10000), 300)).rejects.toThrow();
  expect(decode).not.toHaveBeenCalled();
});
it('bounds the cover and releases decodes finishing after cancellation', async () => {
  const controller = new AbortController();
  const close = vi.fn();
  const decode = vi.fn(async () => {
    controller.abort();
    return { width: 300, height: 150, close };
  });
  vi.stubGlobal('createImageBitmap', decode);
  await expect(bookBitmap(picture(6000, 3000), 300, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
  expect(decode).toHaveBeenCalledWith(expect.any(Blob), { resizeWidth: 300, resizeHeight: 150 });
  expect(close).toHaveBeenCalledOnce();
});
