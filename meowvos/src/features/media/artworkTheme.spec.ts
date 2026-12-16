import { afterEach, describe, expect, it, vi } from 'vitest';
import { artworkTheme, sampleArtworkColors } from './artworkTheme';

function pixels(...colors: number[][]) {
  return new Uint8ClampedArray(colors.flat());
}

describe('artwork themes', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps a small logo hue and ignores neutral or transparent pixels', () => {
    const white = [255, 255, 255, 255];
    const transparent = [0, 0, 255, 0];
    expect(sampleArtworkColors(pixels(white, [40, 40, 40, 255], transparent))).toBeNull();
    const theme = sampleArtworkColors(
      pixels(...Array.from({ length: 100 }, () => white), [170, 25, 25, 255], transparent),
    );
    expect(theme?.[0]).toMatch(/^hsl\(0 /);
    expect(theme?.[1]).toMatch(/^hsl\(0 /);
    expect(sampleArtworkColors(pixels([65, 122, 190, 255]))?.[0]).toMatch(/^hsl\(213 /);
    expect(sampleArtworkColors(pixels([55, 152, 65, 255]))?.[0]).toMatch(/^hsl\(126 /);
  });

  it('shares in-flight work, caches failures briefly and retries after the TTL', async () => {
    vi.useFakeTimers();
    const images: FakeImage[] = [];
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 120;
      naturalHeight = 120;
      constructor() {
        images.push(this);
      }
    }
    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          drawImage() {},
          getImageData: () => ({ data: pixels([170, 25, 25, 255]) }),
        }),
      }),
    });

    const first = artworkTheme('/artwork-retry.png', false);
    expect(artworkTheme('/artwork-retry.png', false)).toBe(first);
    const station = artworkTheme('/artwork-retry.png', true);
    expect(station).not.toBe(first);
    expect(images).toHaveLength(2);
    images[0]!.onerror?.();
    await expect(first).resolves.toBe('unreadable');
    await expect(artworkTheme('/artwork-retry.png', false)).resolves.toBe('unreadable');
    images[1]!.onload?.();
    await expect(station).resolves.toMatchObject({ canBlur: false });

    await vi.advanceTimersByTimeAsync(60_001);
    const retry = artworkTheme('/artwork-retry.png', false);
    images[2]!.onload?.();
    await expect(retry).resolves.toMatchObject({ canBlur: true });
    await expect(artworkTheme('/artwork-retry.png', false)).resolves.toBe(await retry);
    expect(images).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('skips cross-origin artwork without requesting it in CORS mode', async () => {
    const images: unknown[] = [];
    vi.stubGlobal(
      'Image',
      class {
        constructor() {
          images.push(this);
        }
      },
    );
    await expect(
      artworkTheme('https://y.gtimg.cn/music/photo_new/T002R500x500M000002mHNSC3AMxG0.jpg', false),
    ).resolves.toBe('unreadable');
    expect(images).toHaveLength(0);
  });

  it('falls back safely when the browser prevents canvas reads', async () => {
    class LoadedImage {
      onload: (() => void) | null = null;
      set src(_value: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal('Image', LoadedImage);
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          drawImage() {},
          getImageData: () => {
            throw new DOMException('Tainted canvas', 'SecurityError');
          },
        }),
      }),
    });
    await expect(artworkTheme('/artwork-tainted.png', false)).resolves.toBe('unreadable');
  });

  it('times out and clears image listeners', async () => {
    vi.useFakeTimers();
    const image = { onload: null, onerror: null };
    vi.stubGlobal(
      'Image',
      class {
        constructor() {
          return image;
        }
      },
    );
    const request = artworkTheme('/artwork-timeout.png', false);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(request).resolves.toBe('unreadable');
    expect(image.onload).toBeNull();
    expect(image.onerror).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
