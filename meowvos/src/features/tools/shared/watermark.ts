export function stamp(
  ctx: CanvasRenderingContext2D,
  image: HTMLCanvasElement | undefined,
  text: string,
  width: number,
) {
  if (!image) {
    ctx.fillText(text, 0, 0, width);
    return;
  }
  const scale = (width * 0.45) / Math.max(image.width, image.height);
  const w = image.width * scale,
    h = image.height * scale;
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
}
