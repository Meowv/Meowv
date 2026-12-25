import { mount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import { expect, it, vi } from 'vitest';
import PreviewHome from './PreviewHome.vue';
import type { RecentFileItem } from '@/contracts/files';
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
  const recentFiles = {
    list,
    open: vi.fn(async () => 'opened' as const),
    clear: vi.fn(),
    remove: vi.fn(),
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
it('keeps the picker available after a failed history read and allows retry', async () => {
  const { files, recentFiles } = setup();
  recentFiles.list.mockRejectedValueOnce(new Error());
  const view = mount(PreviewHome, { props: { files, foreground: true } });
  await flushPromises();
  await view.get('.intro button').trigger('click');
  expect(files.pick).toHaveBeenCalledOnce();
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
  await view.get('[role=status] button').trigger('click');
  expect(view.findAll('li')).toHaveLength(1);
  view.unmount();
});

it('restores focus to the search field after clearing a no-result filter', async () => {
  const { files } = setup();
  const view = mount(PreviewHome, { attachTo: document.body, props: { files, foreground: true } });
  try {
    await flushPromises();
    const search = view.get('input');
    await search.setValue('missing');
    const clear = view.get('[role=status] button');
    (clear.element as HTMLButtonElement).focus();
    await clear.trigger('click');
    expect(document.activeElement).toBe(search.element);
    expect(view.findAll('li')).toHaveLength(2);
  } finally {
    view.unmount();
  }
});
