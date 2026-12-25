import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { ZipReader } from '@zip.js/zip.js';
import ArchivePreview from './ArchivePreview.vue';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
it('shows metadata for a broken ZIP without registering a successful open', async () => {
  vi.spyOn(ZipReader.prototype, 'getEntriesGenerator').mockImplementation(async function* () {
    throw new Error();
  });
  const view = mount(ArchivePreview, {
    props: { file: new File(['PK'], 'broken.zip'), formatId: 'zip' },
  });
  await flushPromises();
  expect(view.text()).toContain('broken.zip');
  expect(view.text()).toContain('无法读取压缩包');
  expect(view.emitted('ready')).toBeUndefined();
  view.unmount();
});
it.each(['timeout', 'unmount'])(
  'closes a stalled ZIP reader on %s and discards late results',
  async (reason) => {
    vi.useFakeTimers();
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    vi.spyOn(ZipReader.prototype, 'getEntriesGenerator').mockImplementation(async function* () {
      await pending;
      return true as const;
    });
    const close = vi.spyOn(ZipReader.prototype, 'close').mockResolvedValue(undefined);
    const view = mount(ArchivePreview, {
      props: { file: new File(['PK'], 'slow.zip'), formatId: 'zip' },
    });
    if (reason === 'timeout') {
      await vi.advanceTimersByTimeAsync(20000);
      expect(view.text()).toContain('资源限制');
    } else view.unmount();
    expect(close).toHaveBeenCalledOnce();
    finish();
    await flushPromises();
    expect(view.emitted('ready')).toBeUndefined();
    if (reason === 'timeout') view.unmount();
    expect(close).toHaveBeenCalledOnce();
  },
);
