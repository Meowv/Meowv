import { rasterHeader } from '@/core/files/raster';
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
  const { width = 0, height = 0 } = rasterHeader(mime, bytes) ?? {};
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
  // JPEG 元数据和 GIF 首帧描述符可能位于可变长度的头部。
  const head = atob(
    base64.slice(
      0,
      mime === 'image/jpeg' || mime === 'image/gif' ? Math.ceil(headerBytes / 3) * 4 : 44,
    ),
  );
  return rasterPixels(
    mime,
    Uint8Array.from(head, (c) => c.charCodeAt(0)),
  );
}

export async function validateRasterBlob(file: Blob) {
  if (!isRasterMime(file.type) || !file.size || file.size > maxBlobBytes)
    throw new Error('附件格式无效或过大');
  const head = await file
    .slice(0, file.type === 'image/jpeg' || file.type === 'image/gif' ? headerBytes : 33)
    .arrayBuffer();
  rasterPixels(file.type, new Uint8Array(head));
}
