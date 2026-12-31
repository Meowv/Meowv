import { defaultT } from '@/i18n';
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function saveFiles(
  files: { blob: Blob; name: string }[],
  name: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (!files.length) throw Error(defaultT('tools.noFilesToExport'));
  if (files.length === 1) return download(files[0].blob, files[0].name);
  const { ZipWriter, BlobWriter, BlobReader } = await import('@zip.js/zip.js');
  const zip = new ZipWriter(new BlobWriter('application/zip'));
  for (const item of files) {
    signal?.throwIfAborted();
    await zip.add(item.name, new BlobReader(item.blob), { level: 0, signal });
  }
  const blob = await zip.close();
  signal?.throwIfAborted();
  download(blob, name + '.zip');
}
export function canvas(width: number, height: number) {
  if (!(width > 0 && height > 0) || width * height > 24000000 || Math.max(width, height) > 16384)
    throw Error(defaultT('tools.canvasLimitExceededReduceDimensions'));
  const c = document.createElement('canvas');
  c.width = Math.ceil(width);
  c.height = Math.ceil(height);
  return c.getContext('2d', { willReadFrequently: true })!;
}
export function encode(c: HTMLCanvasElement, type = 'image/png', quality = 0.9) {
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) =>
        b?.type === type
          ? resolve(b)
          : reject(Error(defaultT('tools.browserDoesnTSupportThisFormat'))),
      type,
      quality,
    ),
  );
}
