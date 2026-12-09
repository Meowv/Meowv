import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { prepareWallpaper } from './media';

const nativeURL = URL;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'URL',
    class extends nativeURL {
      static createObjectURL = vi
        .fn()
        .mockReturnValueOnce('blob:cached')
        .mockReturnValue('blob:fresh');
      static revokeObjectURL = vi.fn();
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('loads a remote video once using normal media playback', async () => {
  const attempts: (string | null)[] = [];
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (
    this: HTMLVideoElement,
  ) {
    attempts.push(this.crossOrigin);
    Object.defineProperties(this, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 } });
    queueMicrotask(() => this.dispatchEvent(new Event('loadeddata')));
  });
  const url = 'https://example.test/loop.mp4';
  const resource = await prepareWallpaper(
    { kind: 'remote', url, mediaType: 'video' },
    null,
    new AbortController().signal,
  );
  expect(resource).toMatchObject({ kind: 'video', url });
  expect(attempts).toEqual([null]);
});
