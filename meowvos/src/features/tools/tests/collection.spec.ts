import { afterEach, expect, it } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref, type Ref } from 'vue';
import ToolEntryCollection from '../components/ToolEntryCollection.vue';
import { useToolViewMode } from '../session/usage';
import { actionIcon } from '../session/actionIcons';
import { catalog } from '../catalog';
import { defaultT } from '@/i18n';
import { BOOT_RESULT_KEY } from '@/contracts/boot';

afterEach(() => {
  document.body.innerHTML = '';
});

const tool = catalog.find((t) => t.id === 'image')!;
const rows = [
  { key: 'image', tool, action: '', label: tool.title, time: 0 },
  { key: 'image:crop', tool, action: '图片裁剪', label: '图片裁剪', time: 1700000000000 },
];

function mountCollection(props: Record<string, unknown> = {}) {
  return mount(ToolEntryCollection, {
    props: {
      kind: 'home',
      rows,
      layout: 'card',
      favorites: new Set(['image']),
      heading: '全部工具',
      t: defaultT,
      ...props,
    },
  });
}

it('renders card and list layouts and emits view switches and row actions', async () => {
  const wrapper = mountCollection();
  expect(wrapper.find('.tools-grid').exists()).toBe(true);
  expect(wrapper.find('.tools-list').exists()).toBe(false);

  await wrapper.get('[aria-label="列表视图"]').trigger('click');
  expect(wrapper.emitted('update:layout')?.[0]).toEqual(['list']);
  await wrapper.setProps({ layout: 'list' });
  expect(wrapper.find('.tools-list').exists()).toBe(true);

  const openButtons = wrapper.findAll('.tools-card-open');
  await openButtons[1]!.trigger('click');
  expect(wrapper.emitted('open')?.[0]).toEqual([tool, '图片裁剪']);

  await wrapper.findAll('.tools-fav-btn')[0]!.trigger('click');
  expect(wrapper.emitted('toggleFav')?.[0]).toEqual(['image']);
});

it('keeps page-specific actions for recent and favorites in both layouts', async () => {
  const recent = mountCollection({ kind: 'recent', layout: 'card' });
  expect(recent.findAll('.tools-remove-recent')).toHaveLength(2);
  expect(recent.find('.tools-time').exists()).toBe(true);
  expect(recent.find('.tools-clear-recent').exists()).toBe(true);
  await recent.get('.tools-clear-recent').trigger('click');
  expect(recent.emitted('removeRecent')?.[0]).toEqual([]);

  const favorites = mountCollection({ kind: 'favorites', layout: 'list' });
  expect(favorites.findAll('.move-fav')).toHaveLength(1);
  await favorites.get('.move-fav').trigger('click');
  expect(favorites.emitted('move')?.[0]).toEqual(['image:crop', 0]);
});

it('shows distinct action icons for favorites of the same tool and falls back to tool icon', async () => {
  const favoriteRows = [
    { key: 'image:crop', tool, action: '图片裁剪', label: '图片裁剪', time: 0 },
    { key: 'image:compress', tool, action: '图片压缩', label: '图片压缩', time: 0 },
    { key: 'image', tool, action: '', label: tool.title, time: 0 },
  ];
  for (const layout of ['card', 'list'] as const) {
    const wrapper = mountCollection({ kind: 'favorites', layout, rows: favoriteRows });
    const icons = wrapper.findAll('.tools-card-icon');
    expect(icons).toHaveLength(3);
    const [cropHtml, compressHtml, wholeHtml] = icons.map((i) => i.html());
    expect(cropHtml).not.toBe(compressHtml);
    expect(cropHtml).not.toBe(wholeHtml);
    expect(compressHtml).not.toBe(wholeHtml);
  }
  // 兼容直接传稳定 actionId，未知或空操作回退工具图标。
  expect(actionIcon('image', 'crop', tool.icon)).toBe('crop');
  expect(actionIcon('image', '未知操作', tool.icon)).toBe(tool.icon);
  expect(actionIcon('color-picker', '', 'palette')).toBe('palette');
});

it('persists the view mode preference in the scoped storage without touching usage data', async () => {
  const store = new Map<string, unknown>();
  const storage = {
    getJson: async (key: string) => store.get(key) ?? null,
    setJson: async (key: string, value: unknown) => {
      store.set(key, value);
    },
  };
  const boot = { scopeStorage: ref(storage) };

  let current: Ref<'card' | 'list'> | undefined;
  const App = {
    setup() {
      current = useToolViewMode();
      return { mode: current };
    },
    template: '<div>{{ mode }}</div>',
  };

  const first = mount(App, { global: { provide: { [BOOT_RESULT_KEY]: boot } } });
  await flushPromises();
  expect(first.text()).toBe('card');
  current!.value = 'list';
  await flushPromises();
  expect(store.get('tools-view-mode')).toBe('list');
  first.unmount();

  const second = mount(App, { global: { provide: { [BOOT_RESULT_KEY]: boot } } });
  await flushPromises();
  expect(second.text()).toBe('list');
  expect(store.get('tools-usage')).toBeUndefined();
  second.unmount();
});
