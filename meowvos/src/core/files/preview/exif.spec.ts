import { expect, it } from 'vitest';
import { jpegPhotoInfo } from './exif';
import { inspectPreview } from './index';

function sample(little: boolean) {
  const bytes = new Uint8Array(212);
  bytes.set([255, 216, 255, 225, 0, 198, 69, 120, 105, 102, 0, 0]);
  const view = new DataView(bytes.buffer, 12, 190);
  const word = (offset: number, value: number) => view.setUint16(offset, value, little);
  const long = (offset: number, value: number) => view.setUint32(offset, value, little);
  function entry(at: number, tag: number, type: number, count: number, value: number) {
    word(at, tag);
    word(at + 2, type);
    long(at + 4, count);
    if (type === 3) word(at + 8, value);
    else long(at + 8, value);
  }
  word(0, little ? 0x4949 : 0x4d4d);
  word(2, 42);
  long(4, 8);
  word(8, 3);
  entry(10, 0x0110, 2, 7, 120);
  entry(22, 0x8769, 4, 1, 52);
  entry(34, 0x8825, 4, 1, 0xffffffff);
  word(52, 5);
  entry(54, 0x9003, 2, 20, 130);
  entry(66, 0x8827, 3, 1, 400);
  entry(78, 0x829a, 5, 1, 150);
  entry(90, 0x829d, 5, 1, 158);
  entry(102, 0x920a, 5, 1, 166);
  bytes.set(new TextEncoder().encode('Camera'), 132);
  bytes.set(new TextEncoder().encode('2026:12:23 11:10:00'), 142);
  long(150, 1);
  long(154, 125);
  long(158, 28);
  long(162, 10);
  long(166, 50);
  long(170, 1);
  bytes.set([255, 192, 0, 8, 8, 0, 30, 0, 60, 1], 202);
  return bytes;
}
it.each([true, false])(
  'reads bounded JPEG camera settings for little endian = %s',
  async (little) => {
    const file = new File([sample(little)], 'photo.jpg');
    const result = await inspectPreview(file);
    expect(result).toMatchObject({
      kind: 'image',
      width: 60,
      height: 30,
      photo: {
        camera: 'Camera',
        taken: '2026-12-23 11:10:00',
        exposure: '1/125 s',
        aperture: 2.8,
        focal: 50,
        iso: 400,
      },
    });
  },
);
it('ignores truncated segments, out-of-bounds directories and invalid fractions', () => {
  const bytes = sample(true);
  for (let i = 0; i < 202; i++) expect(jpegPhotoInfo(bytes.subarray(0, i))).toBeUndefined();
  const view = new DataView(bytes.buffer, 12);
  view.setUint32(154, 0, true);
  expect(jpegPhotoInfo(bytes)?.exposure).toBeUndefined();
  view.setUint32(30, 0xffffffff, true);
  expect(jpegPhotoInfo(bytes)?.iso).toBeUndefined();
  view.setUint32(4, 0xffffffff, true);
  expect(jpegPhotoInfo(bytes)).toBeUndefined();
});
