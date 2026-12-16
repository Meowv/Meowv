// 验证本地光栅图片头部，不使用浏览器解码器或网络。
const maxDataUrlLength = 10 * 1024 ** 2;
const maxBlobBytes = 10 * 1024 ** 2;
const headerBytes = 256 * 1024;
const maxSide = 12000;
const maxPixels = 24000000;

function isRasterMime(mime: unknown): mime is string {
  return typeof mime === 'string' && /^image\/(png|jpeg|webp|gif)$/.test(mime);
}

function rasterPixels(mime: string, bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (offset: number, value: string) =>
    [...value].every((c, i) => bytes[offset + i] === c.charCodeAt(0));
  let width = 0;
  let height = 0;
  if (
    mime === 'image/png' &&
    bytes.length >= 24 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    ascii(12, 'IHDR')
  ) {
    width = view.getUint32(16);
    height = view.getUint32(20);
  } else if (
    mime === 'image/gif' &&
    bytes.length >= 13 &&
    (ascii(0, 'GIF87a') || ascii(0, 'GIF89a'))
  ) {
    width = view.getUint16(6, true);
    height = view.getUint16(8, true);
  } else if (mime === 'image/webp' && bytes.length >= 30 && ascii(0, 'RIFF') && ascii(8, 'WEBP')) {
    if (ascii(12, 'VP8X') && view.getUint32(16, true) === 10) {
      width = 1 + bytes[24] + 256 * bytes[25] + 65536 * bytes[26];
      height = 1 + bytes[27] + 256 * bytes[28] + 65536 * bytes[29];
    } else if (ascii(12, 'VP8L') && bytes[20] === 0x2f) {
      const dimensions = view.getUint32(21, true);
      width = 1 + (dimensions & 0x3fff);
      height = 1 + ((dimensions >> 14) & 0x3fff);
    } else if (ascii(12, 'VP8 ') && ascii(23, '\x9d\x01\x2a')) {
      width = view.getUint16(26, true) & 0x3fff;
      height = view.getUint16(28, true) & 0x3fff;
    }
  } else if (mime === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= bytes.length && bytes[offset++] === 0xff) {
      while (bytes[offset] === 0xff) offset++;
      if (offset + 3 > bytes.length) break;
      const marker = bytes[offset++];
      const length = view.getUint16(offset);
      if (marker === 0xda || marker === 0xd9 || length < 2 || offset + length > bytes.length) break;
      if (
        [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
          marker,
        )
      ) {
        if (length < 8) break;
        height = view.getUint16(offset + 3);
        width = view.getUint16(offset + 5);
        break;
      }
      offset += length;
    }
  }
  if (!width || !height || Math.max(width, height) > maxSide || width * height > maxPixels)
    throw new Error('图片格式无效或尺寸过大');
  return width * height;
}

export function validateRasterDataUrl(mime: unknown, url: unknown) {
  const prefix = 'data:' + (typeof mime === 'string' ? mime : '') + ';base64,';
  if (
    !isRasterMime(mime) ||
    typeof url !== 'string' ||
    url.length > maxDataUrlLength ||
    !url.startsWith(prefix)
  )
    throw new Error('附件格式无效');
  const base64 = url.slice(prefix.length);
  if (!base64.length || base64.length % 4 !== 0 || !/^[a-z\d+/]+={0,2}$/i.test(base64))
    throw new Error('附件格式无效');
  // JPEG 允许若干元数据段出现在尺寸信息前；其他格式只需固定长度头。
  const head = atob(base64.slice(0, mime === 'image/jpeg' ? Math.ceil(headerBytes / 3) * 4 : 44));
  return rasterPixels(
    mime,
    Uint8Array.from(head, (c) => c.charCodeAt(0)),
  );
}

export async function validateRasterBlob(file: Blob) {
  if (!isRasterMime(file.type) || !file.size || file.size > maxBlobBytes)
    throw new Error('附件格式无效或过大');
  const head = await file.slice(0, file.type === 'image/jpeg' ? headerBytes : 32).arrayBuffer();
  rasterPixels(file.type, new Uint8Array(head));
}
