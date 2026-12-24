import { decode } from 'tiff';
import { ascii, displaySize, withinImageBudget } from '../raster';
export function tiffPixels(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const little = ascii(bytes, 0, 2) === 'II';
  const short = (p: number) => view.getUint16(p, little),
    long = (p: number) => view.getUint32(p, little);
  const start = long(4),
    count = short(start);
  if (short(2) !== 42 || count > 512) throw new Error();
  const fields = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const pos = start + 2 + 12 * i;
    fields.set(short(pos), pos);
  }
  function values(tag: number) {
    const pos = fields.get(tag);
    if (!pos) return [];
    const type = short(pos + 2),
      n = long(pos + 4),
      step = type === 3 ? 2 : 4;
    if ((type !== 3 && type !== 4) || !n || n > 12000) throw new Error();
    const data = n * step > 4 ? long(pos + 8) : pos + 8;
    return Array.from({ length: n }, (_, i) => (type === 3 ? short : long)(data + i * step));
  }
  const width = values(256)[0],
    height = values(257)[0],
    samples = values(277)[0] ?? 1;
  const bits = values(258),
    rows = values(278)[0] ?? height,
    photo = values(262)[0],
    compression = values(259)[0] ?? 1;
  const offsets = values(273),
    lengths = values(279);
  if (
    !withinImageBudget(width, height) ||
    !rows ||
    offsets.length !== Math.ceil(height / rows) ||
    lengths.length !== offsets.length ||
    bits.length !== samples ||
    bits.some((n) => n !== bits[0]) ||
    ![8, 16].includes(bits[0]) ||
    ![1, 5, 32773].includes(compression) ||
    (values(284)[0] ?? 1) !== 1 ||
    (values(274)[0] ?? 1) !== 1 ||
    ![1, 2].includes(values(317)[0] ?? 1) ||
    !(
      (samples === 1 && (photo === 0 || photo === 1)) ||
      (samples === 3 && photo === 2) ||
      (samples === 4 && photo === 2 && values(338)[0] === 2)
    )
  )
    throw new Error();
  let packed = 0;
  for (let i = 0; i < offsets.length; i++) {
    packed += lengths[i];
    if (!lengths[i] || offsets[i] + lengths[i] > bytes.length || packed > bytes.length)
      throw new Error();
  }
  const { resizeWidth: w, resizeHeight: h } = displaySize(width, height);
  const rgba = new Uint8ClampedArray(w * h * 4);
  // 对库可见的目录只保留像素字段，剔除嵌套 EXIF/GPS 指针及无关元数据。
  if (compression !== 32773) {
    const tags = [256, 257, 258, 259, 262, 273, 274, 277, 278, 279, 284, 317, 338];
    let retained = 0;
    for (const [tag, pos] of fields) {
      if (!tags.includes(tag)) continue;
      const n = long(pos + 4);
      if (n > (tag === 273 || tag === 279 ? height : tag === 258 ? 4 : 1)) throw new Error();
      bytes.copyWithin(start + 2 + 12 * retained++, pos, pos + 12);
    }
    view.setUint16(start, retained, little);
    view.setUint32(start + 2 + 12 * retained, 0, little);
    if ((width * height * samples * bits[0]) / 8 > 64 * 1024 ** 2) throw new RangeError();
    const image = decode(bytes, { pages: [0] })[0];
    if (
      image.width !== width ||
      image.height !== height ||
      image.data.length !== width * height * samples
    )
      throw new Error();
    const shift = bits[0] - 8;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const src = (Math.floor((y * height) / h) * width + Math.floor((x * width) / w)) * samples,
          dst = (y * w + x) * 4;
        rgba[dst] = image.data[src] >>> shift;
        rgba[dst + 1] = image.data[src + (samples === 1 ? 0 : 1)] >>> shift;
        rgba[dst + 2] = image.data[src + (samples === 1 ? 0 : 2)] >>> shift;
        rgba[dst + 3] = samples === 4 ? image.data[src + 3] >>> shift : 255;
      }
    return { rgba, width: w, height: h };
  }
  if (bits[0] !== 8 || (values(317)[0] ?? 1) !== 1) throw new Error();
  let target = 0;
  for (let i = 0; i < offsets.length; i++) {
    const first = i * rows,
      last = Math.min(height, first + rows),
      size = (last - first) * width * samples;
    const end = offsets[i] + lengths[i];
    if (end > bytes.length || size > 32 * 1024 ** 2) throw new RangeError();
    let raw = bytes.subarray(offsets[i], end);
    const out = new Uint8Array(size);
    let pos = 0;
    for (let j = 0; j < raw.length && pos < size;) {
      const token = raw[j++];
      if (token === 128) continue;
      const n = token < 128 ? token + 1 : 257 - token;
      if (pos + n > size || j + (token < 128 ? n : 1) > raw.length) throw new Error();
      if (token < 128) {
        out.set(raw.subarray(j, j + n), pos);
        j += n;
      } else out.fill(raw[j++], pos, pos + n);
      pos += n;
    }
    if (pos !== size) throw new Error();
    raw = out;
    while (target < h && Math.floor((target * height) / h) < last) {
      const row = (Math.floor((target * height) / h) - first) * width;
      for (let x = 0; x < w; x++) {
        const src = (row + Math.floor((x * width) / w)) * samples,
          dst = (target * w + x) * 4;
        const value = photo === 0 ? 255 - raw[src] : raw[src];
        rgba[dst] = value;
        rgba[dst + 1] = samples === 1 ? value : raw[src + 1];
        rgba[dst + 2] = samples === 1 ? value : raw[src + 2];
        rgba[dst + 3] = samples === 4 ? raw[src + 3] : 255;
      }
      target++;
    }
  }
  return { rgba, width: w, height: h };
}
