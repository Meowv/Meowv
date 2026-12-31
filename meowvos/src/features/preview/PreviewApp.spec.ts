// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PreviewSource } from '@/contracts/files';
import { WINDOW_COMMAND_BIND, type WindowCommandProvider } from '@/shared/windows/commands';
import ImagePreview from './media/ImagePreview.vue';
import PreviewApp from './PreviewApp.vue';

const fixtures = vi.hoisted(() => ({
  inspect: vi.fn(),
  reader: vi.fn(),
}));
vi.mock('@/core/files/preview', () => ({
  inspectPreview: fixtures.inspect,
  playableGif: async () => true,
  createPreviewTextReader: fixtures.reader,
}));
function entry(id: string, name: string, batchKey?: string, type?: string) {
  const abort = new AbortController();
  const item: PreviewSource = {
    id,
    file: new File(['content'], name, { type }),
    signal: abort.signal,
    batchKey,
    markReady: vi.fn(),
  };
  return { item, abort };
}

function start(
  withCommands = false,
  edit?: (
    file: File,
    target: 'image' | 'pdf' | 'json' | 'encoding-converter' | 'text-json-diff',
  ) => void,
) {
  let deliver: (source: PreviewSource) => void = () => {};
  const pick = vi.fn(async () => {});
  const removeReceiver = vi.fn();
  const providers: WindowCommandProvider[] = [];
  const mountPoint = document.createElement('div');
  document.body.append(mountPoint);
  const wrapper = mount(PreviewApp, {
    attachTo: mountPoint,
    props: {
      edit,
      isForeground: () => true,
      files: {
        pick,
        drop: vi.fn(),
        receive(receiver) {
          deliver = receiver;
          return removeReceiver;
        },
      },
    },
    ...(withCommands
      ? {
          global: {
            provide: {
              [WINDOW_COMMAND_BIND]: (provider: WindowCommandProvider) => {
                providers.push(provider);
                return () => {};
              },
            },
          },
        }
      : {}),
  });
  const dispose = () => {
    wrapper.unmount();
    mountPoint.remove();
  };
  cleanup.push(dispose);
  return {
    wrapper,
    deliver: (source: PreviewSource) => deliver(source),
    pick,
    removeReceiver,
    command: (id: string) =>
      providers.flatMap((provider) => provider.entries()).find((entry) => entry.id === id),
  };
}

const cleanup: Array<() => void> = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fixtures.inspect.mockReset();
  fixtures.reader.mockReset();
});

describe('read-only Preview App', () => {
  it('opens from the approved picker and displays metadata without registering success', async () => {
    fixtures.inspect.mockResolvedValue({ kind: 'info', reason: 'office' });
    const { wrapper, deliver, pick, command } = start(true);
    expect(wrapper.find('.empty .meowv-os-primary-button').exists()).toBe(false);
    await command('file.open')!.invoke('title');
    expect(pick).toHaveBeenCalledOnce();
    const original = entry('1', 'original.dotx');
    deliver(original.item);
    await flushPromises();
    expect(wrapper.text()).toContain('已识别为 Office 文件');
    expect(wrapper.text()).toContain('original.dotx');
    expect(wrapper.find('img, iframe, object, embed, video, audio, canvas, pre').exists()).toBe(
      false,
    );
    expect(original.item.markReady).not.toHaveBeenCalled();
  });

  it('renders text literally and changes one bounded segment at a time', async () => {
    fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
    const readNext = vi
      .fn()
      .mockResolvedValueOnce({
        text: '<strong>只读</strong>',
        done: false,
        bytesRead: 21,
        truncated: false,
      })
      .mockResolvedValueOnce({ text: '后段', done: true, bytesRead: 27, truncated: true });
    fixtures.reader.mockReturnValue({ readNext });
    const { wrapper, deliver } = start();
    const item = entry('read', 'sample.txt').item;
    deliver(item);
    await flushPromises();
    expect(wrapper.get('pre').text()).toBe('<strong>只读</strong>');
    expect(wrapper.find('pre strong').exists()).toBe(false);
    expect(item.markReady).toHaveBeenCalledOnce();
    await wrapper
      .findAll('.text-tools button')
      .find((b) => b.text() === '下一段')!
      .trigger('click');
    await flushPromises();
    expect(wrapper.get('pre').text()).toBe('后段');
    expect(wrapper.text()).toContain('已达到本地预览上限');
    await wrapper
      .findAll('.text-tools button')
      .find((b) => b.text() === '上一段')!
      .trigger('click');
    expect(wrapper.get('pre').text()).toContain('只读');
    expect(readNext).toHaveBeenCalledTimes(2);
  });

  it('inspects only the selected batch entry and ignores stale asynchronous results', async () => {
    let finish: ((value: unknown) => void) | undefined;
    fixtures.inspect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    fixtures.inspect.mockResolvedValue({ kind: 'info', reason: 'unsupported' });
    const { wrapper, deliver } = start();
    const first = entry('old', 'first.txt', 'batch');
    const second = entry('new', 'second.bin', 'batch');
    deliver(first.item);
    deliver(second.item);
    await flushPromises();
    expect(fixtures.inspect).toHaveBeenCalledOnce();
    await wrapper.findAll('.batch-controls button')[1]?.trigger('click');
    await flushPromises();
    finish?.({ kind: 'text', encoding: 'utf-8' });
    await flushPromises();
    expect(wrapper.text()).toContain('second.bin');
    expect(wrapper.text()).not.toContain('first.txt');
    expect(fixtures.reader).not.toHaveBeenCalled();
    expect(first.item.markReady).not.toHaveBeenCalled();
    await wrapper.trigger('keydown', { key: 'ArrowLeft', altKey: true });
    expect(wrapper.text()).toContain('second.bin');
    await wrapper.trigger('keydown', { key: 'ArrowLeft' });
    await flushPromises();
    expect(wrapper.text()).toContain('first.txt');
    await wrapper.trigger('keydown', { key: 'ArrowRight' });
    await flushPromises();
    expect(wrapper.text()).toContain('second.bin');
    second.abort.abort();
    await flushPromises();
    expect(wrapper.text()).toContain('first.txt');
  });

  it('previews as plain metadata for unknown formats', async () => {
    fixtures.inspect.mockResolvedValue({ kind: 'info', reason: 'limit' });
    const { wrapper, deliver } = start();
    deliver(entry('pdf', 'report.pdf').item);
    await flushPromises();
    const target = wrapper
      .findAll('button')
      .find((button) => button.text().includes('在应用中打开'));
    expect(target).toBeUndefined();
  });
});

it('keeps GIFs still until requested and releases playback on foreground loss', async () => {
  const create = vi.fn(() => 'blob:fixture');
  const revoke = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  const wrapper = mount(ImagePreview, {
    props: {
      name: 'test.gif',
      gif: new File([], 'test.gif'),
      width: 1,
      height: 1,
      foreground: true,
      bitmap: { width: 1, height: 1, close: vi.fn() } as unknown as ImageBitmap,
    },
  });
  cleanup.push(() => wrapper.unmount());
  expect(create).not.toHaveBeenCalled();
  await wrapper
    .findAll('button')
    .find((button) => button.text() === '播放动图')!
    .trigger('click');
  await flushPromises();
  expect(wrapper.get('img').attributes('src')).toBe('blob:fixture');
  await wrapper.setProps({ foreground: false });
  expect(wrapper.find('img').exists()).toBe(false);
  expect(revoke).toHaveBeenCalledWith('blob:fixture');
});

it('renders SVG as a static image and releases its URL when closed', async () => {
  const create = vi.fn(() => 'blob:svg');
  const revoke = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke });
  fixtures.inspect.mockResolvedValue({
    kind: 'image',
    mime: 'image/svg+xml',
    width: 120,
    height: 80,
    animated: false,
  });
  const { wrapper, deliver } = start();
  const { item, abort } = entry('svg', 'icon.svg', undefined, 'image/svg+xml');
  deliver(item);
  await flushPromises();
  const img = wrapper.get('img');
  expect(img.attributes('src')).toBe('blob:svg');
  expect(create).toHaveBeenCalledOnce();
  expect(wrapper.find('canvas').exists()).toBe(false);
  expect(item.markReady).not.toHaveBeenCalled();
  await img.trigger('load');
  expect(item.markReady).toHaveBeenCalledOnce();
  abort.abort();
  await flushPromises();
  expect(revoke).toHaveBeenCalledWith('blob:svg');
});

it('requires decoded data for media history and releases the URL when closed', async () => {
  const revoke = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:media', revokeObjectURL: revoke });
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  fixtures.inspect.mockResolvedValue({ kind: 'media', media: 'video', mime: 'video/mp4' });
  const { wrapper, deliver } = start();
  const { item, abort } = entry('video', 'video.mp4');
  deliver(item);
  await flushPromises();
  const video = wrapper.get('video');
  Object.defineProperty(video.element, 'readyState', { value: 1, configurable: true });
  Object.defineProperty(video.element, 'duration', { value: 25 });
  Object.defineProperty(video.element, 'videoWidth', { value: 1280 });
  Object.defineProperty(video.element, 'videoHeight', { value: 720 });
  await video.trigger('loadedmetadata');
  expect(wrapper.text()).toContain('1280 × 720');
  await wrapper.get('.media select').setValue('1.5');
  expect(video.element.playbackRate).toBe(1.5);
  const controls = wrapper.findAll('.media button');
  await controls[2].trigger('click');
  expect(video.element.loop).toBe(true);
  video.element.currentTime = 21;
  await controls[1].trigger('click');
  expect(video.element.currentTime).toBe(25);
  await controls[0].trigger('click');
  expect(video.element.currentTime).toBe(15);
  await video.trigger('loadeddata');
  expect(item.markReady).not.toHaveBeenCalled();
  Object.defineProperty(video.element, 'readyState', { value: 2 });
  await video.trigger('loadeddata');
  expect(item.markReady).toHaveBeenCalledOnce();
  abort.abort();
  await flushPromises();
  expect(pause).toHaveBeenCalled();
  expect(revoke).toHaveBeenCalledWith('blob:media');
});

it.each([
  ['a.tsv', '左\t右', 'td', '左'],
  ['a.csv', '"单元,格",=1+2', 'td', '单元,格'],
  ['a.json', '{"id":1234567890123456789}', 'pre', '1234567890123456789'],
])('结构化只读显示并保留原文 %s', async (name, text, selector, expected) => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  fixtures.reader.mockReturnValue({
    readNext: async () => ({ text, done: true, bytesRead: text.length, truncated: false }),
  });
  const { wrapper, deliver } = start();
  deliver(entry('sample', name).item);
  await flushPromises();
  expect(wrapper.get(selector).text()).toContain(expected);
  await wrapper.get('.text-tools button').trigger('click');
  expect(wrapper.get('pre').text()).toBe(text);
});

it('opens the batch and inspector from the keyboard, closes all entries and returns to the picker', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'info', reason: 'unsupported' });
  const { wrapper, deliver } = start();
  const first = entry('1', 'first.bin', 'batch');
  deliver(first.item);
  deliver(entry('2', 'second.bin', 'batch').item);
  await flushPromises();
  await wrapper.trigger('keydown', { key: 'b' });
  expect(wrapper.findAll('.file-list li')).toHaveLength(2);
  await wrapper.trigger('keydown', { key: 'i' });
  expect(wrapper.find('.info').exists()).toBe(true);
  await wrapper.trigger('keydown', { key: 'Escape' });
  expect(wrapper.find('.info').exists()).toBe(false);
  await wrapper.get('[data-preview-local-command="view.preview-home"]').trigger('click');
  first.abort.abort();
  await flushPromises();
  expect(wrapper.find('.home').exists()).toBe(true);
  expect(wrapper.find('.workspace').exists()).toBe(false);
  expect(document.activeElement).toBe(wrapper.get('.home').element);
});

it('rotates the zoomed image bounds, flips along the visible axes and restores the view without decoding again', async () => {
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  const wrapper = mount(ImagePreview, {
    props: {
      name: 'photo.jpg',
      foreground: true,
      width: 600,
      height: 300,
      bitmap: { width: 600, height: 300, close: vi.fn() } as unknown as ImageBitmap,
    },
  });
  cleanup.push(() => wrapper.unmount());
  const click = (name: string) => wrapper.get('[data-tool="' + name + '"]').trigger('click');
  const frame = wrapper.get<HTMLElement>('.image-frame').element;
  const canvas = wrapper.get('canvas').element;
  await wrapper.get('.image-frame').trigger('dblclick');
  expect(wrapper.get('select').element.value).toBe('100');
  await wrapper.get('.picture-scroll').trigger('wheel', { ctrlKey: true, deltaY: -10 });
  expect(wrapper.get('select').element.value).toBe('125');
  await wrapper.get('select').setValue('150');
  expect(frame.style.width).toBe('900px');
  await click('rotate-right');
  expect(frame.style.width).toBe('450px');
  expect(frame.style.height).toBe('900px');
  await click('flip-horizontal');
  expect(canvas.style.transform.replaceAll(' ', '')).toContain('scale(-1,1)');
  await click('rotate-left');
  expect(canvas.style.transform.replaceAll(' ', '')).toContain('scale(1,-1)');
  await click('flip-vertical');
  await click('restore');
  expect(wrapper.get('select').element.value).toBe('0');
  expect(canvas.style.transform).toContain('rotate(0deg)');
  expect(drawImage).toHaveBeenCalledOnce();
});

it('finds cross-segment hits without refetching previously read chunks', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  const readNext = vi
    .fn()
    .mockResolvedValueOnce({ text: 'abc', done: false })
    .mockResolvedValueOnce({ text: 'de-cde', done: true });
  fixtures.reader.mockReturnValue({ readNext });
  const { wrapper, deliver } = start();
  deliver(entry('search', 'long.txt').item);
  await flushPromises();
  await wrapper.get('.text-tools input').setValue('cde');
  expect(readNext).toHaveBeenCalledOnce();
  await wrapper
    .findAll('button')
    .find((b) => b.text() === '跨段查找')!
    .trigger('click');
  await flushPromises();
  expect(wrapper.get('mark').text()).toBe('cde');
  expect(wrapper.get('pre').text()).toBe('abcde');
  await wrapper.get('[aria-label="下一个匹配"]').trigger('click');
  expect(wrapper.get('pre').text()).toBe('de-cde');
  expect(wrapper.get('mark').text()).toBe('cde');
  expect(readNext).toHaveBeenCalledTimes(2);
});

it('keeps the original reader usable after an incompatible encoding', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  const readNext = vi
    .fn()
    .mockResolvedValueOnce({ text: 'original', done: false })
    .mockResolvedValueOnce({ text: 'next', done: true });
  fixtures.reader
    .mockReturnValueOnce({ readNext })
    .mockReturnValueOnce({ readNext: vi.fn().mockRejectedValue(new Error()) });
  const { wrapper, deliver } = start();
  deliver(entry('1', 'first.txt').item);
  await flushPromises();
  await wrapper.get('.text-tools select').setValue('utf-16le');
  await flushPromises();
  expect(wrapper.text()).toContain('已保留原编码');
  expect(wrapper.get('pre').text()).toBe('original');
  await wrapper
    .findAll('button')
    .find((b) => b.text() === '下一段')!
    .trigger('click');
  await flushPromises();
  expect(wrapper.get('pre').text()).toBe('next');
});

it('cancels encoding reads when switching within the same batch', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  fixtures.reader.mockReturnValue({ readNext: async () => ({ text: 'start', done: true }) });
  const { wrapper, deliver } = start();
  deliver(entry('1', 'first.txt', 'batch').item);
  deliver(entry('2', 'second.txt', 'batch').item);
  await flushPromises();
  let finish!: () => void;
  fixtures.reader.mockReturnValueOnce({
    readNext: () =>
      new Promise((resolve) => {
        finish = () => resolve({ text: 'late', done: true });
      }),
  });
  await wrapper.get('.text-tools select').setValue('big5');
  const signal = fixtures.reader.mock.calls[1][2] as AbortSignal;
  await wrapper.get('.preview').trigger('keydown', { key: 'ArrowRight' });
  await flushPromises();
  expect(signal.aborted).toBe(true);
  finish();
  await flushPromises();
  expect(wrapper.get('pre').text()).toBe('start');
});

it('keeps successfully read segments accessible if a later segment fails', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  const readNext = vi
    .fn()
    .mockResolvedValueOnce({ text: 'first', done: false })
    .mockResolvedValueOnce({ text: 'second', done: false })
    .mockRejectedValueOnce(new Error());
  fixtures.reader.mockReturnValue({ readNext });
  const { wrapper, deliver } = start();
  deliver(entry('1', 'partial.txt').item);
  await flushPromises();
  await wrapper.get('.text-tools input').setValue('second');
  const button = (label: string) => wrapper.findAll('button').find((b) => b.text() === label)!;
  await button('跨段查找').trigger('click');
  await flushPromises();
  expect(wrapper.text()).toContain('无法读取文件');
  await button('下一段').trigger('click');
  expect(wrapper.get('pre').text()).toBe('second');
  expect(readNext).toHaveBeenCalledTimes(3);
});

it('shows one file-drop hint across children and clears it on leave, cancellation and drop', async () => {
  const { wrapper } = start();
  const root = wrapper.get('.preview');
  await root.trigger('dragenter', { dataTransfer: { types: ['text/plain'] } });
  expect(wrapper.find('.drop-hint').exists()).toBe(false);
  const dataTransfer = { types: ['Files'] };
  await root.trigger('dragenter', { dataTransfer });
  await wrapper.get('.intro').trigger('dragenter', { dataTransfer });
  await root.trigger('dragleave');
  expect(wrapper.findAll('.drop-hint')).toHaveLength(1);
  await root.trigger('dragleave');
  expect(wrapper.find('.drop-hint').exists()).toBe(false);
  await root.trigger('dragenter', { dataTransfer });
  await root.trigger('keydown', { key: 'Escape' });
  expect(wrapper.find('.drop-hint').exists()).toBe(false);
  await root.trigger('dragenter', { dataTransfer });
  await root.trigger('drop', { dataTransfer });
  expect(wrapper.find('.drop-hint').exists()).toBe(false);
});
it('surfaces the tools editor in the title bar with icon and label while hiding the picker', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  fixtures.reader.mockReturnValue({ readNext: async () => ({ text: 'hello', done: true }) });
  const edit = vi.fn();
  const { deliver, command } = start(true, edit);
  const { item } = entry('edit', 'note.txt');
  deliver(item);
  await flushPromises();
  expect(command('file.edit-tools')).toMatchObject({
    label: '在工具中打开',
    placement: 'trailing',
    icon: 'binary',
    showLabel: true,
  });
  expect(command('file.open')?.placement).toBeUndefined();
  await command('file.edit-tools')!.invoke('title');
  expect(edit).toHaveBeenCalledWith(item.file, 'encoding-converter');
});
it('routes YAML text to the JSON tool instead of the encoding converter', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  fixtures.reader.mockReturnValue({ readNext: async () => ({ text: 'a: 1', done: true }) });
  const edit = vi.fn();
  const { deliver, command } = start(true, edit);
  const { item } = entry('yaml', 'tools-links.yaml');
  deliver(item);
  await flushPromises();
  expect(command('file.edit-tools')).toMatchObject({
    label: '在工具中打开',
    icon: 'braces',
    showLabel: true,
  });
  await command('file.edit-tools')!.invoke('title');
  expect(edit).toHaveBeenCalledWith(item.file, 'json');
});
it('hides the tools shortcut for markup files shown only as source', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  fixtures.reader.mockReturnValue({
    readNext: async () => ({ text: '<!DOCTYPE html><html></html>', done: true }),
  });
  const edit = vi.fn();
  const { deliver, command } = start(true, edit);
  const { item } = entry('html', 'page.html', undefined, 'text/html');
  deliver(item);
  await flushPromises();
  expect(command('file.edit-tools')).toBeUndefined();
});

it('keeps the active file and restores both panels after resizing', async () => {
  let resize = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  fixtures.inspect.mockResolvedValue({ kind: 'info', reason: 'unsupported' });
  const { wrapper, deliver } = start();
  let width = 1280;
  Object.defineProperty(wrapper.element, 'clientWidth', { get: () => width });
  resize();
  deliver(entry('1', 'first.bin', 'batch').item);
  deliver(entry('2', 'second.bin', 'batch').item);
  await flushPromises();
  await wrapper.trigger('keydown', { key: 'i' });
  await wrapper.trigger('keydown', { key: 'b' });
  const modes = () =>
    wrapper.findAll('aside').map((node) => node.attributes('data-sidebar-motion'));
  expect(modes()).toEqual(['inline', 'inline']);
  width = 900;
  resize();
  await flushPromises();
  expect(modes()).toEqual(['drawer', 'inline']);
  width = 640;
  resize();
  await flushPromises();
  expect(modes()).toEqual(['drawer']);
  width = 1280;
  resize();
  await flushPromises();
  expect(modes()).toEqual(['inline', 'inline']);
  expect(fixtures.inspect).toHaveBeenCalledOnce();
});

it('stops reading on search cancellation and keeps the just-read segment for paging', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  let finish!: () => void;
  const readNext = vi
    .fn()
    .mockResolvedValueOnce({ text: 'first', done: false })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ text: 'second', done: false });
        }),
    )
    .mockResolvedValueOnce({ text: 'third', done: true });
  fixtures.reader.mockReturnValue({ readNext });
  const { wrapper, deliver } = start();
  deliver(entry('1', 'cancel.txt').item);
  await flushPromises();
  const input = wrapper.get('.text-tools input');
  const button = (label: string) => wrapper.findAll('button').find((b) => b.text() === label)!;
  await input.setValue('third');
  await button('跨段查找').trigger('click');
  await input.setValue('');
  finish();
  await flushPromises();
  expect(readNext).toHaveBeenCalledTimes(2);
  expect(wrapper.get('pre').text()).toBe('first');
  await button('下一段').trigger('click');
  expect(wrapper.get('pre').text()).toBe('second');
  expect(readNext).toHaveBeenCalledTimes(2);
  await button('下一段').trigger('click');
  await flushPromises();
  expect(wrapper.get('pre').text()).toBe('third');
});

it('clears search before closing the inspector and respects IME composition', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'text', encoding: 'utf-8' });
  fixtures.reader.mockReturnValue({ readNext: async () => ({ text: 'hello', done: true }) });
  const { wrapper, deliver } = start();
  deliver(entry('1', 'kbd.txt').item);
  await flushPromises();
  await wrapper.trigger('keydown', { key: 'i' });
  const search = wrapper.get<HTMLInputElement>('.text-tools input');
  await search.setValue('hello');
  await search.trigger('keydown', { key: 'Escape', isComposing: true });
  expect(search.element.value).toBe('hello');
  await search.trigger('keydown', { key: 'Escape' });
  expect(search.element.value).toBe('');
  expect(wrapper.find('.panel.info').exists()).toBe(true);
  await search.trigger('keydown', { key: 'Escape', repeat: true });
  expect(wrapper.find('.panel.info').exists()).toBe(true);
  await search.trigger('keydown', { key: 'Escape' });
  expect(wrapper.find('.panel.info').exists()).toBe(false);
});

it('places only the pick command in the title bar and keeps the mode switch beside search', async () => {
  const providers: WindowCommandProvider[] = [];
  const pick = vi.fn(async () => {});
  const list = vi.fn(async () => [
    {
      id: 'r1',
      name: 'a.md',
      size: 10,
      lastOpenedAt: Date.now(),
      canReopen: true,
      appId: 'app-preview',
    },
  ]);
  const mountPoint = document.createElement('div');
  document.body.append(mountPoint);
  const wrapper = mount(PreviewApp, {
    attachTo: mountPoint,
    props: {
      isForeground: () => true,
      files: {
        pick,
        drop: vi.fn(),
        receive: vi.fn(() => () => {}),
        recentFiles: { list, clear: vi.fn(), open: vi.fn(), remove: vi.fn() },
      },
    },
    global: {
      provide: {
        [WINDOW_COMMAND_BIND]: (provider: WindowCommandProvider) => {
          providers.push(provider);
          return () => {};
        },
      },
    },
  });
  cleanup.push(() => {
    wrapper.unmount();
    mountPoint.remove();
  });
  await flushPromises();

  const commands = () => {
    const provider = providers.find((item) =>
      item.entries().some((entry) => entry.id === 'file.open'),
    );
    return provider?.entries() ?? [];
  };
  const find = (id: string) => commands().find((entry) => entry.id === id)!;
  const trailingIds = () =>
    commands()
      .filter((entry) => entry.placement === 'trailing')
      .map((entry) => entry.id);

  expect(trailingIds()).toEqual(['file.open']);
  expect(find('file.open').icon).toBe('folder-open');
  expect(find('file.open').label).toBe('打开文件…');

  const modes = wrapper.findAll('.home header .modes button');
  expect(modes).toHaveLength(2);
  expect(wrapper.find('.home ul.tiles').exists()).toBe(true);
  await modes[1]!.trigger('click');
  expect(wrapper.find('.home ul.tiles').exists()).toBe(false);

  await find('file.open').invoke('title');
  expect(pick).toHaveBeenCalledTimes(1);
});

it('shows the bottom bar only when batch navigation or extra status is needed', async () => {
  fixtures.inspect.mockResolvedValue({ kind: 'plain-text', encoding: 'utf-8' });
  fixtures.reader.mockReturnValue({ readNext: async () => ({ text: 'hello', done: true }) });
  const { wrapper, deliver } = start();
  deliver(entry('1', 'a.txt', 'batch-1').item);
  await flushPromises();
  expect(wrapper.find('footer.status').exists()).toBe(false);
  expect(wrapper.text()).not.toContain('仅本地');

  deliver(entry('2', 'b.txt', 'batch-1').item);
  await flushPromises();
  const footer = wrapper.get('footer.status');
  expect(footer.text()).toContain('1 / 2');
  expect(footer.text()).toContain('上个文件');
  expect(footer.text()).toContain('下个文件');
});
