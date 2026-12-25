import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { effectScope } from 'vue';
import type { Entry, FileEntry } from '@zip.js/zip.js';
import { archiveTree, blockedReason, extractFile } from './archive';
import ZipBrowser from './ZipBrowser.vue';
import { usePreviewSession } from '../usePreviewSession';

function file(filename: string, options: Partial<FileEntry> = {}) {
  return {
    filename,
    directory: false,
    encrypted: false,
    uncompressedSize: 3,
    compressedSize: 3,
    externalFileAttributes: 0,
    getData: vi.fn(async (stream: WritableStream<Uint8Array>) => {
      const writer = stream.getWriter();
      await writer.write(new TextEncoder().encode('abc'));
      await writer.close();
    }),
    ...options,
  } as FileEntry;
}
function folder(filename: string) {
  return { filename, directory: true } as Entry;
}
afterEach(() => vi.unstubAllGlobals());

it('merges implicit directories, retains empty folders, sorts naturally and rejects conflicts', () => {
  const tree = archiveTree([
    file('dir/10.txt'),
    folder('dir/'),
    file('dir/2.txt'),
    folder('empty/'),
  ]);
  expect(tree.root.children.map((node) => node.name)).toEqual(['dir', 'empty']);
  expect(tree.nodes.get('dir')?.children.map((node) => node.name)).toEqual(['2.txt', '10.txt']);
  expect(() => archiveTree([file('dir'), file('dir/a')])).toThrow();
  expect(() => archiveTree([file('a'), file('a')])).toThrow();
});
it('excludes unsafe paths, control characters, special files and links before reading', async () => {
  const entries = [
    '../file',
    '/file',
    'a/../file',
    './file',
    'dir//file',
    'C:/data.txt',
    'a\\b.txt',
    'NUL.txt',
    'b:stream',
    'a\u202etxt',
    'bad\x00.txt',
    'deep/'.repeat(32) + 'file',
  ].map((path) => file(path));
  entries.push(file('link', { externalFileAttributes: 0xa1ff0000 }));
  expect(archiveTree(entries).blocked).toBe(entries.length);
  for (const entry of entries) {
    await expect(extractFile(entry, new AbortController().signal)).rejects.toThrow();
    expect(entry.getData).not.toHaveBeenCalled();
  }
});
it('limits declared size, compression ratio and actual streamed bytes before returning a file', async () => {
  const signal = new AbortController().signal;
  const locked = file('a', { encrypted: true });
  expect(blockedReason(locked)).toBe('archiveEncrypted');
  for (const entry of [
    locked,
    file('a', { uncompressedSize: 33 * 1024 ** 2 }),
    file('a', { uncompressedSize: 2 * 1024 ** 2 }),
    file('a', { compressedSize: -1 }),
  ]) {
    await expect(extractFile(entry, signal)).rejects.toThrow();
    expect(entry.getData).not.toHaveBeenCalled();
  }
  for (const size of [2, 4])
    await expect(extractFile(file('a', { uncompressedSize: size }), signal)).rejects.toThrow();
  const source = file('nested/data.txt');
  const result = await extractFile(source, signal);
  expect(result.name).toBe('data.txt');
  expect(await result.text()).toBe('abc');
  expect(source.getData).toHaveBeenCalledWith(expect.anything(), {
    signal,
    strictness: 'strict',
    checkSignature: true,
    checkOverlappingEntry: true,
  });
});
it('navigates folders, searches all paths and retains the search after member preview', async () => {
  const tree = archiveTree([file('a/b/one.txt'), file('other/Two.txt'), file('archive.zip')]);
  const view = mount(ZipBrowser, { props: { tree, active: true } });
  expect(view.get('[title="archive.zip"]').attributes('disabled')).toBeDefined();
  await view.get('[aria-expanded]').trigger('click');
  await view.get('[title="a/b"]').trigger('click');
  expect(view.findAll('li')).toHaveLength(1);
  await view.get('input').setValue('OTHER/two');
  await view.get('.item').trigger('click');
  await flushPromises();
  expect(view.emitted('member')?.[0]?.[0]).toMatchObject({ name: 'Two.txt' });
  await view.setProps({ active: false });
  await view.setProps({ active: true });
  expect(view.get('input').element.value).toBe('OTHER/two');
  await view.get('input').setValue('');
  expect(view.get('.item').text()).toContain('one.txt');
  view.unmount();
});
it('does not decompress after cancelling the picker or write after a failed check', async () => {
  const source = file('data.txt', { uncompressedSize: 2 });
  const view = mount(ZipBrowser, { props: { tree: archiveTree([source]), active: true } });
  const createWritable = vi.fn();
  const pick = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('', 'AbortError'))
    .mockResolvedValueOnce({ name: 'data.txt', createWritable });
  vi.stubGlobal('showSaveFilePicker', pick);
  const save = view.get('[aria-label="提取 data.txt"]');
  await save.trigger('click');
  await flushPromises();
  expect(source.getData).not.toHaveBeenCalled();
  await save.trigger('click');
  await flushPromises();
  expect(source.getData).toHaveBeenCalledTimes(1);
  expect(createWritable).not.toHaveBeenCalled();
  expect(view.get('footer').text()).toContain('提取失败');
  view.unmount();
});
it.each(['unmount', 'cancel', 'folder', 'search'])(
  'discards pending extraction on %s',
  async (action) => {
    let finish!: () => void;
    const getData = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const view = mount(ZipBrowser, {
      props: {
        tree: archiveTree([
          file('folder/child.txt'),
          file('note', {
            uncompressedSize: 0,
            getData: getData as unknown as FileEntry['getData'],
          }),
        ]),
        active: true,
      },
    });
    await view.get('[title="note"]').trigger('click');
    if (action === 'unmount') view.unmount();
    else if (action === 'cancel') await view.get('footer button').trigger('click');
    else if (action === 'folder') await view.get('[title="folder"]').trigger('click');
    else await view.get('input').setValue('child');
    finish();
    await flushPromises();
    expect(view.emitted('member')).toBeUndefined();
    if (action !== 'unmount') view.unmount();
  },
);
it('keeps the batch owner and history separate from members and clears nested state on switch', async () => {
  const scope = effectScope();
  try {
    const session = scope.run(usePreviewSession)!;
    const abort = new AbortController();
    const zip = {
      id: '1',
      file: new File(['PK\x03\x04'], 'first.zip'),
      signal: abort.signal,
      batchKey: 'batch',
      markReady: vi.fn(),
    };
    session.receive(zip);
    await flushPromises();
    expect(session.archive.value).toBe(zip);
    session.markReady(zip);
    session.openMember(new File(['PK\x03\x04'], 'nested.zip'));
    expect(session.member.value).toBeUndefined();
    session.openMember(new File(['one'], 'note.txt'));
    await flushPromises();
    expect(session.currentText.value).toBe('one');
    const markNext = vi.fn();
    session.receive({ ...zip, markReady: markNext, id: '2', file: new File(['two'], 'next.txt') });
    expect(session.files.value).toHaveLength(2);
    session.backToArchive();
    expect(session.source.value).toBe(zip);
    session.openMember(new File(['one'], 'note.txt'));
    session.move(1);
    await flushPromises();
    expect(session.currentText.value).toBe('two');
    expect(session.member.value).toBeUndefined();
    expect(session.archive.value).toBeUndefined();
    expect(zip.markReady).toHaveBeenCalledOnce();
    expect(markNext).toHaveBeenCalledOnce();
    abort.abort();
    expect(session.source.value).toBeUndefined();
  } finally {
    scope.stop();
  }
});
