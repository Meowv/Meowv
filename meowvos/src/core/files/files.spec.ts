import { afterEach, expect, it, vi } from 'vitest';
import { matchFile, FileInbox } from './sessions';
import { FileFailure, type FileHandler } from '@/domain/file';
import { saveFile, saveAs, pickFiles, readDrop, safeName } from './browser';
import { recentRecord, updateRecent, RECENT_LIMIT } from './recent';

const handler: FileHandler = {
  appId: 'a',
  windowId: 'reader',
  extensions: ['.txt', '.mermaid.json'],
  mimeTypes: ['text/plain'],
  operations: ['read'],
};
const handlers = [handler, { ...handler, appId: 'b', extensions: ['txt', 'json'] }];
const file = new File(['text'], 'DEMO.TXT', { type: 'application/json', lastModified: 20 });
const source = { file, source: 'picker' as const };
const target = { appId: 'a', instanceId: 'reader', scopeKey: 'guest' };
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('prefers the longest suffix and never routes an unknown suffix by a spoofed MIME', () => {
  const match = (name: string) =>
    matchFile({ name, type: 'text/plain' }, handlers).handlers.map((h) => h.appId);
  expect(match('flow.MERMAID.JSON')).toEqual(['a']);
  expect(match('flow.json')).toEqual(['b']);
  expect(match('a.XLSX')).toEqual([]);
  expect(match('README')).toEqual(['a', 'b']);
  expect(matchFile(file, handlers).handlers).toHaveLength(2);
});

it('queues independent deliveries until the owner mounts and serializes an async receiver', async () => {
  const inbox = new FileInbox(target);
  const first = inbox.send(source);
  const second = inbox.send({ ...source, file: new File([], 'b.txt') });
  const seen: string[] = [];
  inbox.receive(async (session) => {
    await Promise.resolve();
    seen.push(session.file.name);
  });
  const [a, b] = await Promise.all([first, second]);
  expect(seen).toEqual(['DEMO.TXT', 'b.txt']);
  expect(a.id).not.toBe(b.id);
  expect(a.file).toBe(file);
  expect(new FileInbox(target).owns(a)).toBe(false);
  expect(inbox.owns(a)).toBe(true);
  inbox.dispose();
  expect(inbox.owns(a)).toBe(false);
});
it('rejects unclaimed, refused and abandoned deliveries', async () => {
  vi.useFakeTimers();
  const inbox = new FileInbox(target);
  const pending = expect(inbox.send(source)).rejects.toMatchObject({ code: 'expired' });
  await vi.advanceTimersByTimeAsync(61000);
  await pending;
  const stop = inbox.receive(() => {
    throw new FileFailure('unsupported');
  });
  await expect(inbox.send(source)).rejects.toMatchObject({ code: 'unsupported' });
  stop();
  const last = inbox.send(source);
  inbox.dispose('scope');
  await expect(last).rejects.toMatchObject({ code: 'scope' });
});
it('stores only scoped metadata and caps recents without conflating names', () => {
  const row = recentRecord(source, 'a');
  expect(row).not.toHaveProperty('file');
  expect(row).toMatchObject({ appId: 'a', name: file.name, size: 4 });
  let rows = [row];
  for (let i = 0; i < RECENT_LIMIT; i++) rows = updateRecent(rows, recentRecord(source, 'a'));
  expect(rows).toHaveLength(RECENT_LIMIT);
  expect(rows).not.toContain(row);
  expect(updateRecent(rows, rows[0])).toHaveLength(RECENT_LIMIT);
});

function writable() {
  const stream = { write: vi.fn(), close: vi.fn(), abort: vi.fn() };
  const raw = {
    getFile: vi.fn(async () => file),
    queryPermission: vi.fn(async () => 'prompt'),
    requestPermission: vi.fn(async () => 'granted'),
    createWritable: vi.fn(async () => stream),
  };
  const handle = raw as unknown as FileSystemFileHandle;
  return { raw, stream, handle };
}
it('自动写回不会弹授权、下载或覆盖外部修改', async () => {
  const { raw, handle } = writable();
  const save = () => saveFile({ ...source, handle }, file, { automatic: true });
  await expect(save()).rejects.toMatchObject({ code: 'permission' });
  expect(raw.requestPermission).not.toHaveBeenCalled();
  raw.queryPermission.mockResolvedValue('granted');
  raw.getFile.mockResolvedValueOnce(new File([], 'changed'));
  await expect(save()).rejects.toMatchObject({ code: 'conflict' });
  expect(raw.createWritable).not.toHaveBeenCalled();
  expect((await save()).status).toBe('saved');
});
it('requires permission and checks disk changes before writing', async () => {
  const { raw, stream, handle } = writable();
  raw.requestPermission.mockResolvedValueOnce('denied');
  await expect(saveFile({ ...source, handle }, file)).rejects.toMatchObject({ code: 'permission' });
  raw.getFile.mockResolvedValueOnce(new File([], 'DEMO.TXT'));
  await expect(saveFile({ ...source, handle }, file)).rejects.toMatchObject({ code: 'conflict' });
  expect(raw.createWritable).not.toHaveBeenCalled();
  stream.close.mockRejectedValueOnce(new DOMException('', 'QuotaExceededError'));
  await expect(saveFile({ ...source, handle }, file)).rejects.toMatchObject({ code: 'quota' });
  expect(stream.abort).toHaveBeenCalled();
  expect((await saveFile({ ...source, handle }, file)).status).toBe('saved');
});
it('aborts an in-progress save before commit when the owner disappears', async () => {
  const { stream, handle } = writable();
  const controller = new AbortController();
  stream.write.mockImplementation(() => controller.abort());
  await expect(
    saveFile({ ...source, handle }, file, { signal: controller.signal }),
  ).rejects.toMatchObject({ code: 'scope' });
  expect(stream.close).not.toHaveBeenCalled();
  expect(stream.abort).toHaveBeenCalled();
});
it('treats native cancellation as normal and falls back on picker denial', async () => {
  vi.stubGlobal(
    'showOpenFilePicker',
    vi
      .fn()
      .mockRejectedValueOnce(new DOMException('', 'AbortError'))
      .mockRejectedValueOnce(new DOMException('', 'SecurityError')),
  );
  const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (
    this: HTMLInputElement,
  ) {
    Object.defineProperty(this, 'files', { value: [file] });
    this.dispatchEvent(new Event('change'));
  });
  expect(await pickFiles()).toEqual([]);
  expect(click).not.toHaveBeenCalled();
  expect((await pickFiles())[0]).toMatchObject({ file });
});
it('snapshots drop items synchronously and skips directories', async () => {
  const items = [
    { kind: 'file', getAsFile: () => file },
    { kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true }) },
  ];
  const result = readDrop({ items } as unknown as DataTransfer);
  items.length = 0;
  expect(await result).toMatchObject([{ file }, { code: 'directory' }]);
});
it('sanitizes names and reports a download separately from a successful write', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('showSaveFilePicker', undefined);
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:test', revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  expect(safeName('../a:b?.txt')).not.toMatch(/[/:?]/);
  expect((await saveAs(file, file.name)).status).toBe('download');
  vi.runAllTimers();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
});

it('uses a native save picker, awaits the close, and never downloads on cancellation', async () => {
  const { handle, stream } = writable();
  const picker = vi
    .fn()
    .mockResolvedValueOnce(handle)
    .mockRejectedValueOnce(new DOMException('', 'AbortError'));
  vi.stubGlobal('showSaveFilePicker', picker);
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
  const result = await saveAs(file, 'draft.txt');
  expect(result).toMatchObject({ status: 'saved', handle });
  expect(stream.close).toHaveBeenCalledOnce();
  expect(picker).toHaveBeenCalledWith({ suggestedName: 'draft.txt' });
  await expect(saveAs(file, 'draft.txt')).rejects.toMatchObject({ code: 'cancelled' });
  expect(click).not.toHaveBeenCalled();
});
