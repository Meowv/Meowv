export interface StampOptions {
  /** Logo 宽度占最大可用宽度的比例（0.1–0.6）。 */
  logoScale?: number;
  /** Logo 区域允许的最大高度（px）。 */
  maxLogoHeight?: number;
}

/** 绘制居中的水印 Logo / 文字；超宽文字自适应缩小字号并支持换行，不水平拉伸变形。 */
export function stamp(
  ctx: CanvasRenderingContext2D,
  image: HTMLCanvasElement | undefined,
  text: string,
  maxWidth: number,
  options: StampOptions = {},
) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = (text || '').split('\n').filter((line) => line.trim().length > 0);
  const baseSize = parseFontSize(ctx.font);
  let size = baseSize;
  if (lines.length) {
    ctx.font = ctx.font.replace(/[\d.]+px/, `${baseSize}px`);
    const widest = Math.max(1, ...lines.map((line) => ctx.measureText(line).width));
    if (widest > maxWidth) {
      size = Math.max(8, (baseSize * maxWidth) / widest);
      ctx.font = ctx.font.replace(/[\d.]+px/, `${size}px`);
    }
  }
  const lineHeight = size * 1.32;
  const textHeight = lines.length * lineHeight;

  let logoW = 0,
    logoH = 0;
  if (image) {
    const targetW = maxWidth * Math.min(0.6, Math.max(0.1, options.logoScale ?? 0.42));
    const maxH = options.maxLogoHeight ?? targetW;
    const fit = Math.min(targetW / Math.max(1, image.width), maxH / Math.max(1, image.height));
    logoW = image.width * fit;
    logoH = image.height * fit;
  }

  const gap = logoH && textHeight ? Math.max(6, size * 0.35) : 0;
  const totalH = logoH + gap + textHeight;
  let cursorY = -totalH / 2;

  if (image && logoH) {
    ctx.drawImage(image, -logoW / 2, cursorY, logoW, logoH);
    cursorY += logoH + gap;
  }
  lines.forEach((line, i) => {
    ctx.fillText(line, 0, cursorY + (i + 0.5) * lineHeight);
  });
}

function parseFontSize(font: string) {
  const m = font.match(/([\d.]+)px/);
  return m ? Number(m[1]) : 24;
}
