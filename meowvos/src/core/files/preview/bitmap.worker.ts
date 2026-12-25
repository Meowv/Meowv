export {};

async function decode(blob: Blob, options: ImageBitmapOptions) {
  if (blob.type === 'image/vnd.adobe.photoshop') {
    const { psdPixels } = await import('./psd');
    const { rgba, width, height } = psdPixels(new Uint8Array(await blob.arrayBuffer()));
    return createImageBitmap(new ImageData(rgba, width, height));
  }
  try {
    return await createImageBitmap(blob, options);
  } catch (error) {
    if (blob.type === 'image/heic' || blob.type === 'image/heif') {
      const { decodeHeif } = await import('./heif');
      return decodeHeif(blob);
    }
    if (blob.type === 'image/tiff') {
      const { tiffPixels } = await import('./tiffPixels');
      const { rgba, width, height } = tiffPixels(new Uint8Array(await blob.arrayBuffer()));
      return createImageBitmap(new ImageData(rgba, width, height));
    }
    throw error;
  }
}
self.onmessage = async ({ data }: MessageEvent<{ blob: Blob; options: ImageBitmapOptions }>) => {
  try {
    const bitmap = await decode(data.blob, data.options);
    self.postMessage(bitmap, { transfer: [bitmap] });
  } catch {
    self.postMessage(null);
  }
};
