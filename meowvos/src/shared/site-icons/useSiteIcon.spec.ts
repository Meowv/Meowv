import { defineComponent, h, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invalidateFavicon, resolveFaviconUrl } from './faviconCache';
import type { IconSource } from './icons';
import { useSiteIcon } from './useSiteIcon';

vi.mock('./faviconCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./faviconCache')>()),
  resolveFaviconUrl: vi.fn(),
  invalidateFavicon: vi.fn(async () => {}),
}));

const NativeURL = URL;
const revoke = vi.fn();
const item = ref<IconSource>({ type: 'link', title: 'Example', url: 'https://example.test' });
const base = ref('/api/v1/os/catalog/favicons?size=64');
let wrapper: VueWrapper | undefined;
let handle: ReturnType<typeof useSiteIcon>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'URL',
    class extends NativeURL {
      static revokeObjectURL = revoke;
    },
  );
  vi.mocked(resolveFaviconUrl).mockResolvedValue('blob:current');
  item.value = { type: 'link', title: 'Example', url: 'https://example.test' };
  base.value = '/api/v1/os/catalog/favicons?size=64';
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
});

function open() {
  wrapper = mount(
    defineComponent({
      setup() {
        handle = useSiteIcon(
          () => item.value,
          () => base.value,
        );
        return () => h('div');
      },
    }),
  );
}

it('waits for the cache before publishing an image URL', async () => {
  let complete!: (value: string) => void;
  vi.mocked(resolveFaviconUrl).mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  open();
  expect(handle.imageSrc.value).toBeUndefined();
  complete('blob:cached');
  await flushPromises();
  expect(handle.imageSrc.value).toBe('blob:cached');
  expect(resolveFaviconUrl).toHaveBeenCalledTimes(1);
});

it('loads a replacement URL after an earlier icon failed', async () => {
  vi.mocked(resolveFaviconUrl).mockRejectedValueOnce(new Error('offline'));
  open();
  await flushPromises();
  expect(handle.imageSrc.value).toBeUndefined();
  item.value = { ...item.value, url: 'https://replacement.test' };
  await flushPromises();
  expect(handle.imageSrc.value).toBe('blob:current');
});

it('discards a late response after changing the item', async () => {
  let complete!: (value: string) => void;
  vi.mocked(resolveFaviconUrl).mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  open();
  item.value = { ...item.value, url: 'https://replacement.test' };
  await flushPromises();
  complete('blob:obsolete');
  await flushPromises();
  expect(handle.imageSrc.value).toBe('blob:current');
  expect(revoke).toHaveBeenCalledWith('blob:obsolete');
});

it('releases a late blob and removes the online listener after unmount', async () => {
  let complete!: (value: string) => void;
  vi.mocked(resolveFaviconUrl).mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  open();
  wrapper!.unmount();
  wrapper = undefined;
  window.dispatchEvent(new Event('online'));
  complete('blob:unmounted');
  await flushPromises();
  expect(revoke).toHaveBeenCalledWith('blob:unmounted');
  expect(resolveFaviconUrl).toHaveBeenCalledTimes(1);
});

it('retries failed icons when the browser comes online', async () => {
  vi.mocked(resolveFaviconUrl).mockRejectedValueOnce(new Error('offline'));
  open();
  await flushPromises();
  window.dispatchEvent(new Event('online'));
  await flushPromises();
  expect(handle.imageSrc.value).toBe('blob:current');
  expect(resolveFaviconUrl).toHaveBeenCalledTimes(2);
});

it('keeps a displayed icon while refreshing and releases the replaced blob', async () => {
  open();
  await flushPromises();
  let complete!: (value: string) => void;
  vi.mocked(resolveFaviconUrl).mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  window.dispatchEvent(new Event('online'));
  await flushPromises();
  expect(handle.imageSrc.value).toBe('blob:current');
  expect(revoke).not.toHaveBeenCalled();
  complete('blob:refreshed');
  await flushPromises();
  expect(handle.imageSrc.value).toBe('blob:refreshed');
  expect(revoke).toHaveBeenCalledWith('blob:current');
});

it('invalidates an image rejected by the decoder and recovers on reconnect', async () => {
  open();
  await flushPromises();
  handle.onImageError();
  expect(handle.imageSrc.value).toBeUndefined();
  expect(invalidateFavicon).toHaveBeenCalledWith('64:https://example.test');
  expect(revoke).toHaveBeenCalledWith('blob:current');
  window.dispatchEvent(new Event('online'));
  await flushPromises();
  expect(handle.imageSrc.value).toBe('blob:current');
});

it('uses a custom image directly and resets its error after changing the URL', async () => {
  item.value = { ...item.value, icon: 'https://images.example/icon.png' };
  open();
  expect(handle.imageSrc.value).toBe('https://images.example/icon.png');
  expect(resolveFaviconUrl).not.toHaveBeenCalled();
  handle.onImageError();
  item.value = { ...item.value, icon: 'https://images.example/new.png' };
  await flushPromises();
  expect(handle.imageSrc.value).toBe('https://images.example/new.png');
  expect(invalidateFavicon).not.toHaveBeenCalled();
});

it('keeps requested favicon sizes in separate cache entries', async () => {
  open();
  await flushPromises();
  expect(resolveFaviconUrl).toHaveBeenLastCalledWith(
    expect.stringContaining('size=64&url='),
    '64:https://example.test',
  );
  base.value = '/api/v1/os/catalog/favicons?size=128';
  await flushPromises();
  expect(resolveFaviconUrl).toHaveBeenLastCalledWith(
    expect.stringContaining('size=128&url='),
    '128:https://example.test',
  );
});
