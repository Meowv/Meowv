import { flushPromises, mount } from '@vue/test-utils';
import { shallowRef } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { FileReceiver, WindowFiles } from '@/contracts/files';
import type { LocalDocument } from '@/core/files/documentStore';
import type { FileSession } from '@/domain/file';
import { defaultT } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import EditorMenu from '@/shared/documents/EditorMenu.vue';
import * as scene from './scene';
import WhiteboardApp from './WhiteboardApp.vue';

const { emptyScene } = scene;

const { mountWhiteboard, download, stores } = vi.hoisted(() => ({
  mountWhiteboard: vi.fn<typeof import('./editor').mountWhiteboard>(),
  download: vi.fn<(blob: Blob, name: string) => void>(),
  stores: new Map<string, Map<string, LocalDocument<string>>>(),
}));

vi.mock('@/shared/composables/useToast', () => ({ showToast: vi.fn() }));
vi.mock('./editor', () => ({ mountWhiteboard }));
vi.mock('@/shared/documents/export', () => ({ download }));
vi.mock('@/core/files/documentStore', () => ({
  DocumentConflict: class extends Error {},
  documentStore(scope: string, app: string) {
    const key = scope + ':' + app;
    if (!stores.has(key)) stores.set(key, new Map());
    const rows = stores.get(key)!;
    return {
      list: async () => [...rows.values()],
      read: async (id: string) => rows.get(id),
      async write(doc: LocalDocument<string>, remove = false) {
        const info = {
          id: doc.id,
          title: doc.title,
          createdAt: doc.createdAt,
          updatedAt: Date.now(),
          revision: 'saved',
        };
        if (remove) rows.delete(doc.id);
        else rows.set(doc.id, { ...doc, ...info });
        return info;
      },
    };
  },
}));

const boards: ReturnType<typeof board>[] = [];
function board(host: HTMLElement) {
  const shadow = host.attachShadow({ mode: 'open' });
  const input = document.createElement('input');
  shadow.append(input);
  const dispose = vi.fn(() => input.remove());
  return {
    input,
    flush: vi.fn(),
    dispose,
    theme: vi.fn(),
    refresh: vi.fn(),
    releaseInput: vi.fn(),
    focus: vi.fn(() => input.focus()),
    containsFocus: () => shadow.activeElement === input,
    importLibrary: vi.fn(async (_file: File) => {}),
    importImage: vi.fn(async (_file: File) => {}),
    image: vi.fn(async (format: string) => new Blob(['image'], { type: 'image/' + format })),
  };
}

let scopeId = 0;
const views: { unmount(): void }[] = [];
function setup({ foreground = () => true }: { foreground?: () => boolean } = {}) {
  const account = 'account-' + ++scopeId;
  let receive!: FileReceiver;
  const handle = { createWritable: vi.fn() } as unknown as FileSystemFileHandle;
  const session = (file: File): FileSession => ({
    file,
    handle,
    source: 'app',
    id: file.name,
    appId: 'whiteboard',
    instanceId: 'whiteboard',
    createdAt: 0,
    scopeKey: account,
    signal: new AbortController().signal,
  });
  const files = {
    receive(fn: FileReceiver) {
      receive = fn;
      return () => {};
    },
    drop: vi.fn(),
    pick: vi.fn(),
    save: vi.fn<WindowFiles['save']>(),
    saveAs: vi.fn<WindowFiles['saveAs']>(),
    open: vi.fn(async ({ file }: { file: File }) => receive(session(file))),
  } satisfies Partial<WindowFiles> as unknown as WindowFiles;
  vi.mocked(files.save).mockResolvedValue({
    status: 'saved',
    file: new File([], 'from-disk.excalidraw'),
    handle,
  });
  vi.mocked(files.saveAs).mockResolvedValue({
    status: 'saved',
    file: new File([], 'renamed.excalidraw'),
    handle,
  });
  const view = mount(WhiteboardApp, {
    attachTo: document.body,
    props: { files, visible: true, isForeground: foreground },
    global: {
      provide: {
        [BOOT_RESULT_KEY as symbol]: { scopeStorage: shallowRef({ keyOf: () => account }) },
      },
    },
  });
  views.push(view);
  return {
    account,
    files,
    view,
    openFile: (name: string, text = emptyScene) => receive(session(new File([text], name))),
    async click(label: string) {
      await view
        .findAll('button')
        .find((b) => b.text() === defaultT(label))!
        .trigger('click');
      await flushPromises();
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('showSaveFilePicker', vi.fn());
  vi.mocked(showToast).mockClear();
  mountWhiteboard.mockReset().mockImplementation(async (host, options) => {
    const runtime = board(host);
    boards.push(runtime);
    options.ready();
    return runtime;
  });
});
afterEach(async () => {
  for (const view of views.splice(0)) view.unmount();
  await flushPromises();
  document.documentElement.removeAttribute('data-meowv-os-appearance');
  boards.length = 0;
  stores.clear();
  download.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('lazily mounts the canvas, persists edits, responds to theme and releases on minimize', async () => {
  const { view, account } = setup();
  await flushPromises();
  expect(mountWhiteboard).not.toHaveBeenCalled();
  expect(view.find('iframe').exists()).toBe(false);

  await view.get('.welcome .primary').trigger('click');
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledTimes(1));
  const [host, callbacks] = mountWhiteboard.mock.calls[0];
  expect(host).toBe(view.get('.whiteboard-canvas').element);
  expect(callbacks.scene).toBe(emptyScene);
  const [first] = boards;
  expect(first.focus).toHaveBeenCalledOnce();
  document.documentElement.dataset.meowvOsAppearance = 'dark';
  await vi.waitFor(() => expect(first.theme).toHaveBeenLastCalledWith('dark'));

  const edited = JSON.stringify({ ...JSON.parse(emptyScene), appState: { scrollX: 20 } });
  callbacks.change(edited);
  await view.setProps({ visible: false });
  expect(first.dispose).toHaveBeenCalledOnce();
  expect(view.find('.whiteboard-canvas').exists()).toBe(false);
  expect(callbacks.active()).toBe(false);
  callbacks.change(emptyScene);

  await flushPromises();
  expect([...stores.get(account + ':whiteboard')!.values()][0].content).toBe(edited);
  await view.setProps({ visible: true });
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledTimes(2));
  expect(mountWhiteboard.mock.calls[1][0]).not.toBe(host);
  expect(mountWhiteboard.mock.calls[1][1]).toMatchObject({ scene: edited, theme: 'dark' });
});

it('ignores late mount callbacks and disposes an editor completing after its host closes', async () => {
  const { view, openFile } = setup();
  let finish!: () => void;
  mountWhiteboard.mockImplementationOnce((host) => {
    const runtime = board(host);
    boards.push(runtime);
    return new Promise((resolve) => {
      finish = () => resolve(runtime);
    });
  });
  await openFile('old.excalidraw');
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledTimes(1));
  const [, stale] = mountWhiteboard.mock.calls[0];
  const [old] = boards;
  await view.setProps({ visible: false });
  await view.setProps({ visible: true });
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledTimes(2));
  stale.ready();
  stale.warning();
  finish();
  await flushPromises();
  expect(old.dispose).toHaveBeenCalledOnce();
  expect(old.focus).not.toHaveBeenCalled();
  expect(view.text()).not.toContain(defaultT('whiteboard.invalid'));
  expect(boards[1].dispose).not.toHaveBeenCalled();
});

it('keeps an invalid unsaved canvas available for undo while hidden', async () => {
  const { files, view, openFile } = setup();
  await openFile('file.excalidraw');
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledOnce());
  const [, callbacks] = mountWhiteboard.mock.calls[0];
  callbacks.warning();
  await view.setProps({ visible: false });
  expect(boards[0].dispose).not.toHaveBeenCalled();
  expect(callbacks.isForeground()).toBe(false);
  expect(view.find('.whiteboard-canvas').exists()).toBe(true);
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  expect(await files.canClose?.()).toBe(false);
  await view.setProps({ visible: true });
  callbacks.change(emptyScene);
  await flushPromises();
  expect(await files.canClose?.()).toBe(true);
  expect(mountWhiteboard).toHaveBeenCalledOnce();
});

it('routes composed shortcuts to the foreground window and ignores composition', async () => {
  let foreground = 0;
  const a = setup({ foreground: () => foreground === 0 });
  const b = setup({ foreground: () => foreground === 1 });
  await a.openFile('a.excalidraw');
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledTimes(1));
  await b.openFile('b.excalidraw');
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledTimes(2));
  function shortcut(editor: number, key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', {
      key,
      ctrlKey: true,
      bubbles: true,
      composed: true,
      cancelable: true,
      ...init,
    });
    boards[editor].input.dispatchEvent(event);
    return event;
  }
  expect(shortcut(1, 's').defaultPrevented).toBe(false);
  expect(shortcut(0, 's', { isComposing: true }).defaultPrevented).toBe(false);
  expect(shortcut(0, 's').defaultPrevented).toBe(true);
  await flushPromises();
  expect(shortcut(0, 'o').defaultPrevented).toBe(true);
  foreground = 1;
  expect(shortcut(0, 'o').defaultPrevented).toBe(false);
  expect(shortcut(1, 's', { shiftKey: true }).defaultPrevented).toBe(true);
  await flushPromises();
  expect(a.files.save).toHaveBeenCalledOnce();
  expect(a.files.pick).toHaveBeenCalledOnce();
  expect(b.files.save).not.toHaveBeenCalled();
  expect(b.files.saveAs).toHaveBeenCalledWith(expect.any(Function), 'b.excalidraw');
});

it('keeps the scene savable when a library change fails', async () => {
  const { openFile, click, files } = setup();
  await openFile('ok.excalidraw');
  await vi.waitFor(() => expect(boards).toHaveLength(1));
  const [, callbacks] = mountWhiteboard.mock.calls[0];
  callbacks.libraryWarning();
  await click('documents.save');
  expect(files.save).toHaveBeenCalledOnce();
});

it('releases held keys when another window takes the foreground without moving focus', async () => {
  const foreground = shallowRef(true);
  const { openFile } = setup({ foreground: () => foreground.value });
  await openFile('keys.excalidraw');
  await vi.waitFor(() => expect(boards).toHaveLength(1));
  foreground.value = false;
  await flushPromises();
  expect(boards[0].releaseInput).toHaveBeenCalledOnce();
  expect(boards[0].dispose).not.toHaveBeenCalled();
});

it('keeps file sessions, library and exports connected to the document window', async () => {
  const { account, files, view, openFile, click } = setup();
  await expect(openFile('invalid.excalidraw', '{}')).rejects.toMatchObject({ code: 'unsupported' });
  expect(mountWhiteboard).not.toHaveBeenCalled();
  await openFile('from-disk.excalidraw');
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledOnce());
  expect(view.get('header [role="status"]').text()).toBe('已保存到此浏览器');
  await click('documents.saveAs');
  expect(showToast).toHaveBeenLastCalledWith('已另存为文件「renamed.excalidraw」。');
  expect(view.get('header [role="status"]').text()).toBe('已保存到此浏览器');
  expect(files.saveAs).toHaveBeenCalledWith(expect.any(Function), 'from-disk.excalidraw');
  expect(files.open).toHaveBeenCalledOnce();
  await click('documents.save');
  expect(files.save).toHaveBeenCalledWith(
    expect.objectContaining({ file: expect.objectContaining({ name: 'renamed.excalidraw' }) }),
    expect.any(Function),
  );
  expect(showToast).toHaveBeenLastCalledWith('已写入原文件「from-disk.excalidraw」。');

  let reachedCanvas = false;
  const [runtime] = boards;
  runtime.input.addEventListener('drop', () => (reachedCanvas = true));
  const event = new Event('drop', { bubbles: true, composed: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'] } });
  vi.mocked(files.drop).mockImplementationOnce((e) => expect(e.defaultPrevented).toBe(false));
  runtime.input.dispatchEvent(event);
  expect(files.drop).toHaveBeenCalledOnce();
  expect(reachedCanvas).toBe(false);
  expect(event.defaultPrevented).toBe(true);

  const library = new File(['{}'], 'local.excalidrawlib');
  const libraryPicker = view.get<HTMLInputElement>('input[accept=".excalidrawlib"]');
  Object.defineProperty(libraryPicker.element, 'files', { value: [library] });
  await libraryPicker.trigger('change');
  expect(runtime.importLibrary).toHaveBeenCalledWith(library);
  const image = new File(['svg fixture'], 'local.svg', { type: 'image/svg+xml' });
  const normalized = new File(['raster fixture'], 'local.png', { type: 'image/png' });
  const normalize = vi.spyOn(scene, 'normalizeLocalImage').mockResolvedValue(normalized);
  const imagePicker = view.get<HTMLInputElement>('input[accept*="image/png"]');
  Object.defineProperty(imagePicker.element, 'files', { value: [image] });
  await imagePicker.trigger('change');
  await flushPromises();
  expect(normalize).toHaveBeenCalledWith(image);
  expect(runtime.importImage).toHaveBeenCalledWith(normalized);
  const [, callbacks] = mountWhiteboard.mock.calls[0];
  callbacks.updateLibrary('library fixture');
  await flushPromises();
  expect(stores.get(account + ':whiteboard-library')?.get('library')?.content).toBe(
    'library fixture',
  );

  const exportPicker = view
    .findAllComponents(EditorMenu)
    .find((menu) => menu.props('label') === defaultT('documents.export'))!;
  expect(
    exportPicker.props('entries').some((entry) => entry.id === 'export-png' && !entry.disabled),
  ).toBe(true);
  for (const value of ['png', 'svg', 'excalidraw', 'excalidrawlib']) {
    exportPicker.vm.$emit('select', 'export-' + value, exportPicker.element);
    await flushPromises();
  }
  const options = { scale: 1, selected: false, background: true };
  expect(runtime.image.mock.calls).toEqual([
    ['png', options],
    ['svg', options],
  ]);
  expect(showToast).toHaveBeenLastCalledWith('已发起副本下载，不会改写原文件。');
  expect(files.save).toHaveBeenCalledOnce();
  expect(files.saveAs).toHaveBeenCalledOnce();
  expect(download.mock.calls.map(([, name]) => name)).toEqual([
    'from-disk.png',
    'from-disk.svg',
    'from-disk.excalidraw',
    defaultT('whiteboard.libraryFile'),
  ]);

  await view.setProps({ visible: false });
  await view.setProps({ visible: true });
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledTimes(2));
  expect(mountWhiteboard.mock.calls[1][1].library).toBe('library fixture');
});

it('only offers downloading a browser draft when the native picker is unavailable', async () => {
  vi.stubGlobal('showSaveFilePicker', undefined);
  const { files, view, click } = setup();
  vi.mocked(files.saveAs).mockResolvedValueOnce({ status: 'download' });
  await view.get('.welcome .primary').trigger('click');
  await flushPromises();
  const actions = view.findAll('header button').map((b) => b.text());
  expect(actions).toContain('下载副本');
  expect(actions).not.toContain('另存为…');
  expect(actions).not.toContain('保存到原文件');
  await click('documents.downloadCopy');
  expect(files.save).not.toHaveBeenCalled();
  expect(files.open).not.toHaveBeenCalled();
  expect(files.saveAs).toHaveBeenCalledOnce();
  expect(showToast).toHaveBeenLastCalledWith('已发起副本下载，不会改写原文件。');
  expect(view.get('header [role="status"]').text()).toBe('已保存到此浏览器');
});

it('reports runtime startup status and retries in the same local document', async () => {
  let fail!: (reason?: unknown) => void;
  mountWhiteboard.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        fail = reject;
      }),
  );
  const { view, openFile, click } = setup();
  await openFile('keep.excalidraw');
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledOnce());
  expect(view.get('.app-content-state').attributes('data-kind')).toBe('loading');
  const file = view.get('[aria-label="文件"]');
  const imageButton = () =>
    [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((button) =>
      button.textContent?.includes(defaultT('whiteboard.importImage')),
    )!;
  await file.trigger('click');
  expect(imageButton().disabled).toBe(true);
  fail(new Error('checker: load failed'));
  await flushPromises();
  expect(view.get('.app-content-state').attributes('data-kind')).toBe('error');
  expect(imageButton().disabled).toBe(true);
  expect(view.get('.doc-title').text()).toBe('keep');
  await file.trigger('click');
  await click('documents.retryEditor');
  await vi.waitFor(() => expect(mountWhiteboard).toHaveBeenCalledTimes(2));
  expect(mountWhiteboard.mock.calls[0][0]).not.toBe(mountWhiteboard.mock.calls[1][0]);
  expect(mountWhiteboard.mock.calls[1][1].scene).toBe(mountWhiteboard.mock.calls[0][1].scene);
  expect(view.find('.app-content-state').exists()).toBe(false);
  await file.trigger('click');
  expect(imageButton().disabled).toBe(false);
  expect(view.get('.doc-title').text()).toBe('keep');
});
