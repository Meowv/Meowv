import { mount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import { expect, it, vi } from 'vitest';
import PreviewHome from './PreviewHome.vue';
import { showToast } from '@/shared/composables/useToast';
import type { RecentFileItem } from '@/contracts/files';

vi.mock('@/shared/composables/useToast', () => ({ showToast: vi.fn() }));

function setup() {
  const row = {
    id: 'one',
    name: 'folder/one.MD',
    size: 1024,
    lastOpenedAt: 100,
    canReopen: true,
    appId: 'app-preview',
  };
  const list = vi.fn(async (): Promise<RecentFileItem[]> => [
    row,
    { ...row, id: 'two', name: 'two.pdf', canReopen: false },
  ]);
  const change = () => ({ count: 1, undo: vi.fn(async () => 1) });
  const recentFiles = {
    list,
    open: vi.fn(async () => 'opened' as const),
    clear: vi.fn(async () => change()),
    remove: vi.fn(async () => change()),
  };
  const files = { recentFiles, pick: vi.fn(), drop: vi.fn(), receive: vi.fn() };
  return { files, recentFiles, row };
}
it('filters metadata without reading files, switches modes and reopens only authorized entries', async () => {
  const { files, recentFiles } = setup();
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  await flushPromises();
  expect(view.findAll('.tiles li')).toHaveLength(2);
  expect(view.text()).not.toContain('folder/');
  expect(view.find('header .meowv-os-primary-button').exists()).toBe(false);
  expect(recentFiles.open).not.toHaveBeenCalled();
  await view.findAll('.modes button')[1]!.trigger('click');
  expect(view.find('.tiles').exists()).toBe(false);
  await view.get('input').setValue('md');
  expect(view.findAll('li')).toHaveLength(1);
  await view.get('li button').trigger('click');
  expect(recentFiles.open).toHaveBeenCalledWith('one', expect.any(Function));
  await view.get('input').setValue('pdf');
  await view.get('li button').trigger('click');
  expect(files.pick).toHaveBeenCalledOnce();
  expect(recentFiles.open).toHaveBeenCalledOnce();
  await view.get('input').setValue('missing');
  expect(view.findAll('li')).toHaveLength(0);
  view.unmount();
});
it('ignores a delayed history response after switching file scopes', async () => {
  const { files, recentFiles, row } = setup();
  let release!: (rows: RecentFileItem[]) => void;
  recentFiles.list.mockReturnValueOnce(
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  const next = setup();
  next.recentFiles.list.mockResolvedValueOnce([]);
  await view.setProps({ files: next.files });
  release([row]);
  await flushPromises();
  expect(view.find('li').exists()).toBe(false);
  view.unmount();
});
it('offers a clickable welcome icon that opens the picker', async () => {
  const { files, recentFiles } = setup();
  recentFiles.list.mockResolvedValueOnce([]);
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  await flushPromises();
  expect(view.get('.intro h2').text()).toBe('打开任意文件预览查看');
  const action = view.get('.intro button');
  expect(action.attributes('aria-label')).toBe('打开文件…');
  expect(action.text()).toBe('');
  await action.trigger('click');
  expect(files.pick).toHaveBeenCalledOnce();
  view.unmount();
});
it('keeps retry available after a failed history read and recovers', async () => {
  const { files, recentFiles } = setup();
  recentFiles.list.mockRejectedValueOnce(new Error());
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  await flushPromises();
  expect(view.find('.intro button').exists()).toBe(false);
  await view.get('[role=alert] button').trigger('click');
  await flushPromises();
  expect(view.findAll('li')).toHaveLength(2);
  view.unmount();
});

it('refreshes the home page when the file menu clears or restores history', async () => {
  const { files, recentFiles } = setup();
  const revision = ref(0);
  Object.defineProperty(recentFiles, 'revision', { get: () => revision.value });
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  await flushPromises();
  expect(view.findAll('li')).toHaveLength(2);
  recentFiles.list.mockResolvedValueOnce([]);
  revision.value++;
  await flushPromises();
  expect(view.findAll('li')).toHaveLength(0);
  revision.value++;
  await flushPromises();
  expect(view.findAll('li')).toHaveLength(2);
  view.unmount();
});
it('avoids flashing the welcome view and clears empty searches', async () => {
  const { files, recentFiles, row } = setup();
  let release!: (rows: RecentFileItem[]) => void;
  recentFiles.list.mockReturnValueOnce(
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  expect(view.find('.intro').exists()).toBe(false);
  release([row]);
  await flushPromises();
  expect(view.find('.intro').exists()).toBe(false);
  await view.get('input').setValue('missing');
  await view.get('input').trigger('keydown', { key: 'Escape' });
  expect(view.findAll('li')).toHaveLength(1);
  view.unmount();
});

it('centers a buttonless no-result hint and clears it with Escape while keeping focus', async () => {
  const { files } = setup();
  const view = mount(PreviewHome, { attachTo: document.body, props: { files, foreground: true } });
  try {
    await flushPromises();
    const search = view.get('input');
    await search.setValue('missing');
    const hint = view.get('.no-results');
    expect(hint.text()).toBe('没有匹配的文件');
    expect(hint.find('button').exists()).toBe(false);
    (search.element as HTMLInputElement).focus();
    await search.trigger('keydown', { key: 'Escape' });
    expect((search.element as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(search.element);
    expect(view.findAll('li')).toHaveLength(2);
  } finally {
    view.unmount();
  }
});

it('explains entries that need reselection and shows grid times', async () => {
  const { files } = setup();
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  await flushPromises();
  expect(view.findAll('.label small')).toHaveLength(1);
  expect(view.find('.label small').text()).toBe('需重新选择本地文件');
  expect(view.text()).not.toContain('可拖入多个文件');
  expect(view.findAll('.tiles time')).toHaveLength(2);
  view.unmount();
});

it('formats timestamps with the year only when they are not from the current year', async () => {
  const { files, recentFiles, row } = setup();
  const year = new Date().getFullYear();
  recentFiles.list.mockResolvedValueOnce([
    { ...row, lastOpenedAt: new Date(year, 1, 3, 4, 5).getTime() },
    { ...row, id: 'old', lastOpenedAt: new Date(year - 1, 1, 3, 4, 5).getTime() },
  ]);
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  await flushPromises();
  const times = view.findAll('time');
  expect(times[0]!.text()).not.toContain(String(year));
  expect(times[1]!.text()).toContain(String(year - 1));
  view.unmount();
});

it('removes a record from the home page without opening files and supports undo', async () => {
  const { files, recentFiles } = setup();
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  await flushPromises();

  await view.findAll('li .remove')[1]!.trigger('click');
  await flushPromises();
  expect(recentFiles.remove).toHaveBeenCalledWith('two', expect.any(Function));
  expect(recentFiles.clear).not.toHaveBeenCalled();
  expect(recentFiles.open).not.toHaveBeenCalled();
  expect(files.pick).not.toHaveBeenCalled();

  const toastMock = vi.mocked(showToast);
  expect(toastMock).toHaveBeenCalledTimes(1);
  const undoRun = toastMock.mock.calls[0]![1]?.action?.run;
  expect(undoRun).toBeTypeOf('function');
  const listCalls = recentFiles.list.mock.calls.length;
  undoRun!();
  await flushPromises();
  expect(recentFiles.list.mock.calls.length).toBeGreaterThan(listCalls);
  view.unmount();
});
