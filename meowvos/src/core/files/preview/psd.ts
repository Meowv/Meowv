import { ascii, displaySize, withinImageBudget } from '../raster';

export function psdHeader(data: Uint8Array) {
  if (data.length < 26 || ascii(data, 0, 4) !== '8BPS') return;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const width = view.getUint32(18),
    height = view.getUint32(14),
    channels = view.getUint16(12),
    mode = view.getUint16(24);
  if (
    view.getUint16(4) !== 1 ||
    data.subarray(6, 12).some(Boolean) ||
    view.getUint16(22) !== 8 ||
    !((mode === 3 && (channels === 3 || channels === 4)) || (mode === 1 && channels === 1))
  )
    return;
  return { width, height, animated: false };
}

// 仅解码合成图。跳过色表、图像资源、图层与蒙版，不解析嵌入对象。
export function psdPixels(data: Uint8Array) {
  const header = psdHeader(data);
  if (!header || !withinImageBudget(header.width, header.height)) throw new RangeError();
  const { width, height } = header;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const channels = view.getUint16(12);
  let pos = 26,
    alpha = false;
  for (let i = 0; i < 3; i++) {
    const size = view.getUint32(pos);
    pos += 4;
    if (i === 2 && size >= 6 && view.getUint32(pos) >= 2) alpha = view.getInt16(pos + 4) < 0;
    pos += size;
  }
  const compression = view.getUint16(pos);
  pos += 2;
  if (compression > 1) throw new Error();
  const lengths = pos;
  if (compression) pos += 2 * height * channels;
  const { resizeWidth: w, resizeHeight: h } = displaySize(width, height);
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  const row = new Uint8Array(width);
  for (let c = 0; c < channels; c++) {
    let y = 0;
    for (let i = 0; i < height; i++) {
      const end = pos + (compression ? view.getUint16(lengths + 2 * (c * height + i)) : width);
      if (end > data.length) throw new Error();
      if (!compression) {
        row.set(data.subarray(pos, end));
        pos = end;
      } else {
        let x = 0;
        while (pos < end) {
          const code = view.getInt8(pos++);
          if (code === -128) continue;
          const n = code < 0 ? 1 - code : 1 + code;
          if (x + n > width || pos + (code < 0 ? 1 : n) > end) throw new Error();
          if (code < 0) row.fill(data[pos++], x, x + n);
          else {
            row.set(data.subarray(pos, pos + n), x);
            pos += n;
          }
          x += n;
        }
        if (x !== width) throw new Error();
      }
      if (Math.floor((y * height) / h) !== i) continue;
      for (let x = 0; x < w; x++) {
        const value = row[Math.floor((x * width) / w)],
          dst = 4 * (y * w + x);
        if (channels === 1) rgba.fill(value, dst, dst + 3);
        else if (c !== 3 || alpha) rgba[dst + c] = value;
      }
      y++;
    }
  }
  return { rgba, width: w, height: h };
}
