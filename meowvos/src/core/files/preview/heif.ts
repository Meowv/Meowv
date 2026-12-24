import createHeif from 'libheif-js/libheif-wasm/libheif-bundle.mjs';
import { displaySize, withinImageBudget } from '../raster';

export async function decodeHeif(blob: Blob) {
  const lib = await createHeif();
  const images = new lib.HeifDecoder().decode(new Uint8Array(await blob.arrayBuffer()));
  try {
    const image = images.find((item) => item.is_primary());
    if (!image) throw new Error();
    const width = image.get_width(),
      height = image.get_height();
    if (!withinImageBudget(width, height)) throw new RangeError();
    const target = new ImageData(width, height);
    await new Promise<void>((resolve, reject) =>
      image.display(target, (result) => (result ? resolve() : reject(new Error()))),
    );
    return await createImageBitmap(target, displaySize(width, height));
  } finally {
    for (const item of images) item.free();
  }
}
