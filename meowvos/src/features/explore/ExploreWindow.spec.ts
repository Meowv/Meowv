import { createPinia, setActivePinia } from 'pinia';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { ApiClient, setApiClient, meowvOSApi } from '@/core/api';
import type { PresetCategory, PresetSite, SearchResult, SitesResponse } from '@/core/api/types';
import { DESKTOP_LIMITS } from '@/domain/desktop';
import { useDesktopStore } from '@/features/desktop';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import ExploreWindow from './ExploreWindow.vue';
import ExploreFolderTitleAction from './ExploreFolderTitleAction.vue';

vi.mock('@/shared/site-icons/faviconCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/site-icons/faviconCache')>()),
  resolveFaviconUrl: vi.fn(async () => 'blob:explore-icon'),
  invalidateFavicon: vi.fn(async () => {}),
}));

const NativeURL = URL;

const categories: PresetCategory[] = [
  { id: 'a', name: 'Video', icon: '🎬', sort_order: 1, site_count: 45 },
  { id: 'b', name: 'AI', icon: '🤖', sort_order: 2, site_count: 1 },
];
const sites: PresetSite[] = Array.from({ length: 45 }, (_, index) => ({
  id: `site-${index}`,
  title: `Site ${index}`,
  url: `https://site-${index}.example/`,
  icon: '',
  description: '',
  sort_order: index,
}));
let wrapper: VueWrapper | undefined;
let titleAction: VueWrapper | undefined;

beforeEach(() => {
  vi.stubGlobal(
    'URL',
    class extends NativeURL {
      static revokeObjectURL = vi.fn();
    },
  );
  setActivePinia(createPinia());
  const desktop = useDesktopStore();
  desktop.restoreStorage(null, { layout: { pages: [[]] } });
  setApiClient(new ApiClient({ baseUrl: '/api/v1/os' }));
  vi.spyOn(meowvOSApi.catalog, 'categories').mockResolvedValue({ categories });
  vi.spyOn(meowvOSApi.catalog, 'sites').mockResolvedValue({ sites });
});

afterEach(() => {
  wrapper?.unmount();
  titleAction?.unmount();
  wrapper = undefined;
  titleAction = undefined;
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  clearToasts();
  setApiClient(null);
});

async function open() {
  wrapper = mount(ExploreWindow, { props: { t: (key: string) => key } });
  titleAction = mount(ExploreFolderTitleAction);
  await flushPromises();
  return wrapper;
}

function categoryButton(id: string) {
  return wrapper!.find(`[data-explore-category="${id}"]`);
}

function folderButton() {
  return titleAction!.find('[data-explore-folder-action]');
}

async function chooseFirstPage() {
  const page = Array.from(document.querySelectorAll('button')).find((button) =>
    button.textContent?.includes('explore.addToPage'),
  );
  if (page) {
    page.click();
    await flushPromises();
  }
}

it('adds every category row, including rows beyond the visible slice, and allows adding again after undo', async () => {
  await open();
  expect(wrapper!.findAll('[data-explore-site]')).toHaveLength(30);
  await folderButton().trigger('click');
  await chooseFirstPage();
  const desktop = useDesktopStore();
  expect(desktop.layout.pages[0]?.find((item) => item.type === 'folder')?.children).toHaveLength(
    45,
  );
  expect(folderButton().attributes('disabled')).toBeDefined();

  desktop.rollback();
  await flushPromises();
  expect(folderButton().attributes('disabled')).toBeUndefined();
  await folderButton().trigger('click');
  await chooseFirstPage();
  expect(desktop.layout.pages[0]?.find((item) => item.type === 'folder')?.children).toHaveLength(
    45,
  );
});

it('keeps duplicate URLs out of a category folder and restores the single-site button after undo', async () => {
  await open();
  const addButton = () => wrapper!.find('[data-explore-site="site-0"] button:last-child');
  await addButton().trigger('click');
  await chooseFirstPage();
  const desktop = useDesktopStore();
  expect(addButton().attributes('disabled')).toBeDefined();
  desktop.rollback();
  await flushPromises();
  expect(addButton().attributes('disabled')).toBeUndefined();
  await addButton().trigger('click');
  await chooseFirstPage();
  await folderButton().trigger('click');
  await chooseFirstPage();
  const children = desktop.layout.pages[0]?.find((item) => item.type === 'folder')?.children;
  expect(children).toHaveLength(44);
  expect(children?.some((site) => site.url === sites[0]!.url)).toBe(false);
});

it('switches back to a cached category while another category is loading', async () => {
  await open();
  let complete!: (value: SitesResponse) => void;
  vi.mocked(meowvOSApi.catalog.sites).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  await categoryButton('b').trigger('click');
  expect(folderButton().attributes('disabled')).toBeDefined();
  expect(wrapper!.findAll('[data-explore-site]')).toHaveLength(0);
  await categoryButton('a').trigger('click');
  expect(vi.mocked(meowvOSApi.catalog.sites).mock.calls.at(-1)?.[1]?.aborted).toBe(true);
  expect(wrapper!.findAll('[data-explore-site]')).toHaveLength(30);
  expect(folderButton().attributes('disabled')).toBeUndefined();
  complete({ sites: [{ ...sites[0]!, id: 'late-site' }] });
  await flushPromises();
  expect(wrapper!.find('[data-explore-site="late-site"]').exists()).toBe(false);
});

it('preserves server search relevance and clears an in-flight search when selecting the current category', async () => {
  await open();
  vi.useFakeTimers();
  const results: SearchResult[] = [sites[10]!, sites[0]!].map((site) => ({
    ...site,
    category_id: 'a',
    category_name: 'Video',
    category_icon: '🎬',
  }));
  vi.spyOn(meowvOSApi.catalog, 'search').mockResolvedValue({ results });
  await wrapper!.find('input').setValue('site');
  await vi.advanceTimersByTimeAsync(300);
  await flushPromises();
  expect(
    wrapper!.findAll('[data-explore-site]').map((row) => row.attributes('data-explore-site')),
  ).toEqual(['site-10', 'site-0']);
  await wrapper!.find('input').setValue('late');
  await categoryButton('a').trigger('click');
  await vi.advanceTimersByTimeAsync(300);
  expect(wrapper!.find('input').element.value).toBe('');
  expect(wrapper!.findAll('[data-explore-site]')).toHaveLength(30);
});

it('shows a retryable catalog error and uses letter icons after image errors', async () => {
  vi.mocked(meowvOSApi.catalog.categories).mockRejectedValueOnce(new Error('offline'));
  await open();
  expect(wrapper!.get('[role=alert]').text()).toContain('explore.categoriesError');
  expect(toastItems.value[0]?.message).toBe('explore.categoriesError');
  expect(toastItems.value[0]?.action?.label).toBe('common.retry');
  await wrapper!
    .findAll('button')
    .find((button) => button.text() === 'common.retry')!
    .trigger('click');
  await flushPromises();
  expect(toastItems.value).toHaveLength(0);
  expect(wrapper!.findAll('[data-explore-site]')).toHaveLength(30);
  const row = wrapper!.find('[data-explore-site="site-0"]');
  expect(row.find('img').attributes('src')).toBe('blob:explore-icon');
  await row.find('img').trigger('error');
  expect(row.find('img').exists()).toBe(false);
  expect(row.text()).toContain('S');
});

it('keeps search usable after a category request fails', async () => {
  await open();
  vi.mocked(meowvOSApi.catalog.sites).mockRejectedValueOnce(new Error('offline'));
  await categoryButton('b').trigger('click');
  await flushPromises();
  expect(wrapper!.get('[role=alert]').text()).toContain('explore.sitesError');
  expect(toastItems.value[0]?.message).toBe('explore.sitesError');

  vi.useFakeTimers();
  vi.spyOn(meowvOSApi.catalog, 'search').mockResolvedValue({
    results: [
      {
        ...sites[0]!,
        category_id: 'a',
        category_name: 'Video',
        category_icon: '🎬',
      },
    ],
  });
  await wrapper!.find('input').setValue('site');
  await vi.advanceTimersByTimeAsync(300);
  await flushPromises();
  expect(wrapper!.findAll('[data-explore-site]')).toHaveLength(1);
  expect(wrapper!.text()).not.toContain('explore.sitesError');
});

it('rejects a category folder that would exceed the layout limit', async () => {
  await open();
  const desktop = useDesktopStore();
  const children = Array.from({ length: DESKTOP_LIMITS.maxItems - 1 }, (_, index) => ({
    id: `existing-${index}`,
    type: 'link' as const,
    title: 'Existing',
    url: `https://existing-${index}.example`,
  }));
  desktop.restoreStorage(null, {
    layout: {
      pages: [
        [
          {
            id: 'existing-folder',
            type: 'folder',
            title: 'Existing',
            children,
          },
        ],
      ],
    },
  });
  const layout = desktop.layout;
  await folderButton().trigger('click');
  await chooseFirstPage();
  expect(desktop.layout).toBe(layout);
  expect(toastItems.value.some((item) => item.message === 'explore.desktopFull')).toBe(true);
});

it('shows the hostname for a site without a description and exposes the URL as a tooltip', async () => {
  const view = await open();
  const siteLink = view.get('[data-explore-site="site-0"] a');
  expect(siteLink.text()).toContain('site-0.example');
  expect(siteLink.text()).not.toContain(sites[0]!.url);
  expect(siteLink.attributes('title')).toBe(sites[0]!.url);
});

it('copies a link with inline feedback on the copy button instead of a global toast', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const view = await open();
  const button = view.get('[data-explore-site="site-0"] button:first-child');
  expect(button.attributes('aria-label')).toBe('explore.copyUrl');

  vi.useFakeTimers();
  await button.trigger('click');
  await Promise.resolve();
  await nextTick();
  expect(writeText).toHaveBeenCalledWith(sites[0]!.url);
  expect(toastItems.value).toHaveLength(0);
  expect(button.attributes('aria-label')).toBe('explore.copied');
  expect(button.classes()).toContain('explore-copy-done');

  await vi.advanceTimersByTimeAsync(1999);
  await nextTick();
  expect(button.attributes('aria-label')).toBe('explore.copied');
  await vi.advanceTimersByTimeAsync(1);
  await nextTick();
  expect(button.attributes('aria-label')).toBe('explore.copyUrl');
  expect(button.classes()).not.toContain('explore-copy-done');
});

it('reports a failed copy with an error toast', async () => {
  const writeText = vi.fn().mockRejectedValue(new Error('denied'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const view = await open();
  const button = view.get('[data-explore-site="site-0"] button:first-child');
  await button.trigger('click');
  await flushPromises();
  expect(toastItems.value[0]).toMatchObject({ kind: 'error', message: 'explore.copyFailed' });
  expect(button.attributes('aria-label')).toBe('explore.copyUrl');
});

it('clears the search and restores the active category', async () => {
  const view = await open();
  await view.get('input[type="search"]').setValue('video');
  expect(categoryButton('a').attributes('aria-current')).toBeUndefined();
  await view.get('button[aria-label="common.clearSearch"]').trigger('click');
  expect(view.get<HTMLInputElement>('input[type="search"]').element.value).toBe('');
  expect(categoryButton('a').attributes('aria-current')).toBe('page');
  expect(view.findAll('[data-explore-site]')).toHaveLength(30);
});
