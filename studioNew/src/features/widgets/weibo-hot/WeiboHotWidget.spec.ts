import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, studioApi } from '@/core/api';
import { defaultT } from '@/i18n';
import WeiboHotWidget from './WeiboHotWidget.vue';
import { previewWeiboHot } from './preview';
import { clearToasts, toastItems } from '@/shared/composables/useToast';

const weibo = () => ({
  items: [
    { title: 'Hot topic', url: 'https://s.weibo.com/weibo?q=hot', rank: 3, heat: 12000, tag: '热' },
  ],
  updatedAt: Date.now(),
});

let wrapper: VueWrapper | undefined;
function open(size: 'medium' | 'large' | 'tall' | 'xlarge' = 'medium') {
  wrapper = mount(WeiboHotWidget, {
    props: {
      size,
      label: 'Feed',
      language: 'zh',
      t: (key, params) => (params?.count ? `${key} ${params.count}` : key),
    },
  });
  return wrapper;
}

afterEach(() => {
  wrapper?.unmount();
  clearToasts();
  vi.restoreAllMocks();
});

it('renders rank, tag and heat and rejects an unsafe destination', async () => {
  vi.spyOn(studioApi.weibo, 'hot').mockResolvedValue({
    items: [
      weibo().items[0]!,
      { title: 'Broken destination', url: 'javascript:alert(1)', rank: 5 },
    ],
    updatedAt: Date.now(),
  });
  const view = open();
  await flushPromises();
  expect(view.text()).toMatch(/3Hot topic热1.2万/);
  const rows = view.findAll('[title="Hot topic"], [title="Broken destination"]');
  expect(rows[0]!.attributes('href')).toBe('https://s.weibo.com/weibo?q=hot');
  expect(rows[0]!.attributes('target')).toBe('_blank');
  expect(rows[0]!.attributes('rel')).toBe('noopener noreferrer');
  // 不安全的目标不渲染 href：没有点击处理器，也不会中键跳转。
  expect(rows[1]!.attributes('href')).toBeUndefined();
  expect(rows[1]!.attributes('aria-disabled')).toBe('true');
});

it('renders every returned row at every supported size', async () => {
  const items = Array.from({ length: 24 }, (_, index) => ({
    title: `Topic ${index + 1}`,
    rank: index + 1,
    heat: 12000,
  }));
  vi.spyOn(studioApi.weibo, 'hot').mockResolvedValue({ items, updatedAt: Date.now() });

  for (const size of ['medium', 'large', 'tall', 'xlarge'] as const) {
    const view = open(size);
    await flushPromises();
    expect(view.findAll('[data-weibo-row]')).toHaveLength(24);
    expect(view.get('[data-weibo-card]').attributes('data-size')).toBe(size);
    view.unmount();
    wrapper = undefined;
  }
});

it('shows spinner-only feedback without text or button background while refreshing', async () => {
  let resolve!: (value: ReturnType<typeof weibo>) => void;
  vi.spyOn(studioApi.weibo, 'hot')
    .mockResolvedValueOnce(weibo())
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
  const view = open();
  await flushPromises();

  const button = view.get('[aria-label="widget.weiboHot.refresh"]');
  expect(button.find('span').exists()).toBe(false);
  expect(button.classes()).not.toContain('bg-white/[0.08]');
  expect(button.classes()).not.toContain('border-white/15');

  await button.trigger('click');
  await flushPromises();

  expect(button.attributes('disabled')).toBeDefined();
  expect(button.attributes('aria-busy')).toBe('true');
  expect(button.get('svg').classes()).toContain('animate-spin');
  expect(button.text().trim()).toBe('');
  expect(button.find('span').exists()).toBe(false);
  expect(button.classes()).not.toContain('bg-white/[0.08]');
  expect(button.classes()).not.toContain('border-white/15');

  resolve(weibo());
  await flushPromises();
  expect(button.attributes('disabled')).toBeUndefined();
  expect(button.attributes('aria-busy')).toBeUndefined();
});

it('keeps the spin visible for a minimum duration when the request resolves immediately', async () => {
  vi.spyOn(studioApi.weibo, 'hot').mockResolvedValue(weibo());
  const view = open();
  await flushPromises();

  vi.useFakeTimers();
  try {
    const button = view.get('[aria-label="widget.weiboHot.refresh"]');
    await button.trigger('click');
    await vi.advanceTimersByTimeAsync(0);

    expect(button.get('svg').classes()).toContain('animate-spin');
    expect(button.attributes('disabled')).toBeUndefined();

    await vi.advanceTimersByTimeAsync(600);
    expect(button.get('svg').classes()).not.toContain('animate-spin');
  } finally {
    vi.useRealTimers();
  }
});

it('keeps the last feed during an outage and heals on reconnect', async () => {
  const lookup = vi
    .spyOn(studioApi.weibo, 'hot')
    .mockResolvedValueOnce(weibo())
    .mockRejectedValueOnce(new ApiError('offline', 0))
    .mockResolvedValueOnce(weibo());
  const view = open();
  await flushPromises();
  await view.get('[aria-label="widget.weiboHot.refresh"]').trigger('click');
  await flushPromises();
  expect(view.text()).toContain('Hot topic');
  window.dispatchEvent(new Event('online'));
  await flushPromises();
  expect(lookup).toHaveBeenCalledTimes(3);
  expect(toastItems.value).toHaveLength(0);
});

it('reports a manual refresh that fails without a cached feed', async () => {
  vi.spyOn(studioApi.weibo, 'hot').mockRejectedValue(new ApiError('offline', 0));
  const view = open();
  await flushPromises();
  await view.get('[aria-label="widget.weiboHot.refresh"]').trigger('click');
  await flushPromises();
  expect(toastItems.value.map(({ message }) => message)).toEqual([
    'Feed · widget.weiboHot.loadFailed',
  ]);
});

it('renders a valid empty feed and retries to a populated feed', async () => {
  vi.spyOn(studioApi.weibo, 'hot')
    .mockResolvedValueOnce({ ...weibo(), items: [] })
    .mockResolvedValueOnce(weibo());
  const view = open();
  await flushPromises();
  expect(view.text()).toContain('widget.weiboHot.noRows');
  expect(view.text()).not.toContain('Hot topic');
  await view.get('[aria-label="widget.weiboHot.refresh"]').trigger('click');
  await flushPromises();
  expect(view.text()).toContain('Hot topic');
});

it('renders preview data without calling the API', async () => {
  const lookup = vi.spyOn(studioApi.weibo, 'hot');
  wrapper = mount(WeiboHotWidget, {
    props: {
      size: 'medium',
      label: 'Feed',
      language: 'zh',
      previewData: weibo(),
      t: (key) => key,
    },
  });
  await flushPromises();
  expect(wrapper.text()).toContain('Hot topic');
  expect(lookup).not.toHaveBeenCalled();
});

it('fills the gallery preview with ranked, tagged and heated sample rows', async () => {
  const preview = previewWeiboHot(defaultT);
  expect(preview.items).toHaveLength(12);
  expect(preview.items[0]).toMatchObject({ rank: 1, heat: 1280000, tag: '沸' });
  expect(preview.items.every(({ title }) => !title.startsWith('widget.gallery.'))).toBe(true);

  const lookup = vi.spyOn(studioApi.weibo, 'hot');
  wrapper = mount(WeiboHotWidget, {
    props: {
      size: 'xlarge',
      label: 'Feed',
      language: 'zh',
      previewData: preview,
      t: defaultT,
    },
  });
  await flushPromises();
  expect(wrapper.findAll('[data-weibo-row]')).toHaveLength(12);
  expect(wrapper.text()).toContain(defaultT('widget.gallery.sampleConcert'));
  expect(wrapper.text()).toContain('沸');
  expect(lookup).not.toHaveBeenCalled();
});
