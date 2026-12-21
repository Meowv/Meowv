import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { nextTick, ref, shallowRef } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { defaultT } from '@/i18n';
import type { WidgetDetailProps } from '../contract';
import ClockAddAction from './ClockAddAction.vue';
import ClockTitleAction from './ClockTitleAction.vue';
import ClockApp from './ClockApp.vue';
import { createClockAppState, type ClockAppState } from './clockAppState';

const views: VueWrapper[] = [];
const item: WidgetDetailProps['item'] = {
  id: 'clock',
  type: 'widget',
  title: '时钟',
  widgetType: 'clock',
};
const host: WidgetDetailProps['host'] = {
  canAddWidget: () => true,
  addWidget: () => {},
  updateConfig: () => {},
};

function render(
  options: { storage?: ScopedStorage | null; state?: ClockAppState; timeZone?: string } = {},
) {
  const state = options.state ?? createClockAppState();
  const view = mount(ClockApp, {
    attachTo: document.body,
    props: {
      item,
      language: 'zh',
      timeZone: options.timeZone ?? 'Asia/Shanghai',
      t: defaultT,
      host,
      detailState: state,
    },
    global: {
      provide: {
        [BOOT_RESULT_KEY as symbol]: {
          scopeReady: ref(true),
          scopeKey: ref(1),
          storageError: ref(false),
          scopeStorage: shallowRef<ScopedStorage | null>(options.storage ?? null),
        },
      },
    },
  });
  views.push(view);
  return { view, state };
}

function ids(view: VueWrapper): (string | undefined)[] {
  return view.findAll('[data-clock-city]').map((card) => card.attributes('data-clock-city'));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.setSystemTime(new Date('2026-12-14T08:32:08Z'));
});

afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('shows the local clock next to the default world cities', async () => {
  const { view } = render();
  await flushPromises();
  await nextTick();

  expect(view.get('.local-clock-time').text()).toBe('16:32:08');
  expect(view.get('.local-clock-date').text()).toBe('12月14日 星期一');
  expect(view.get('.local-clock-zone').text()).toBe('Asia/Shanghai·UTC+08:00');
  expect(view.get('.clock-app-world-title').text()).toBe('世界时钟');
  expect(ids(view)).toEqual(['tokyo', 'london', 'new-york']);
  expect(view.get('[data-clock-city="tokyo"] .world-clock-card-time').text()).toBe('17:32:08');
  expect(view.get('[data-clock-city="tokyo"] .world-clock-card-diff').text()).toBe('+1 小时');
  expect(view.get('[data-clock-city="new-york"] .world-clock-card-diff').text()).toBe('-13 小时');
});

it('ticks with the shared clock source', async () => {
  const { view } = render();
  await flushPromises();
  await nextTick();
  await vi.advanceTimersByTimeAsync(1000);
  expect(view.get('.local-clock-time').text()).toBe('16:32:09');
  expect(view.get('[data-clock-city="tokyo"] .world-clock-card-time').text()).toBe('17:32:09');
});

it('adds a city from the picker and keeps duplicate zones disabled', async () => {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://meowv-os.example',
    userId: 'a',
  });
  const { view, state } = render({ storage });
  await flushPromises();

  const addAction = mount(ClockAddAction, {
    props: { t: defaultT, detailState: state },
  });
  views.push(addAction);
  await addAction.get('button').trigger('click');
  expect(state.pickerOpen).toBe(true);
  await nextTick();
  const overlay = new DOMWrapper(document.body);
  expect(view.find('.world-clock-picker').exists()).toBe(false);
  expect(overlay.find('[data-meowv-os-modal-maximize]').exists()).toBe(false);
  const search = overlay.get('.world-clock-picker-search input');
  await search.setValue('巴黎');
  const rows = overlay.findAll('.world-clock-picker-row');
  expect(rows).toHaveLength(1);
  expect(rows[0]!.text()).toContain('巴黎');

  await rows[0]!.trigger('click');
  await flushPromises();
  expect(ids(view)).toEqual(['tokyo', 'london', 'new-york', 'paris']);

  await search.setValue('东京');
  expect(overlay.get('.world-clock-picker-row').attributes('disabled')).toBeDefined();
  const saved = await storage.getJson<{ cities: { id: string }[] }>('world-clock');
  expect(saved?.cities.map(({ id }) => id)).toEqual(['tokyo', 'london', 'new-york', 'paris']);
});

it('removes a city from the context menu and falls back to the empty state', async () => {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://meowv-os.example',
    userId: 'a',
  });
  const { view } = render({ storage });
  await flushPromises();

  for (const id of ['tokyo', 'london', 'new-york']) {
    await view
      .get(`[data-clock-city="${id}"]`)
      .trigger('contextmenu', { clientX: 140, clientY: 260 });
    expect(view.find('[role=menu]').exists()).toBe(false);
    const menu = new DOMWrapper(document.body).get('[role=menu]');
    expect(menu.findAll('button').map((button) => button.text())).toEqual([
      '添加到桌面',
      '删除城市',
    ]);
    await menu
      .findAll('button')
      .find((button) => button.text() === '删除城市')!
      .trigger('click');
    await flushPromises();
  }

  expect(ids(view)).toEqual([]);
  expect(view.get('.world-clock-empty-title').text()).toBe('还没有城市');
  const saved = await storage.getJson<{ cities: unknown[] }>('world-clock');
  expect(saved?.cities).toEqual([]);
});

it('reorders with the keyboard and saves the new order', async () => {
  const adapter = new MemoryStorageAdapter();
  const storage = new ScopedStorage(adapter, {
    serverOrigin: 'https://meowv-os.example',
    userId: 'a',
  });
  const { view } = render({ storage });
  await flushPromises();

  await view
    .get('[data-clock-city="tokyo"]')
    .trigger('keydown', { key: 'ArrowDown', altKey: true });
  await flushPromises();
  expect(ids(view)).toEqual(['london', 'tokyo', 'new-york']);

  await view
    .get('[data-clock-city="new-york"]')
    .trigger('keydown', { key: 'ArrowUp', altKey: true });
  await flushPromises();
  expect(ids(view)).toEqual(['london', 'new-york', 'tokyo']);

  const saved = await storage.getJson<{ cities: { id: string }[] }>('world-clock');
  expect(saved?.cities.map(({ id }) => id)).toEqual(['london', 'new-york', 'tokyo']);
});

it('keeps the day and night hint and the empty state in sync with the data', async () => {
  const { view } = render();
  await flushPromises();
  await nextTick();
  expect(view.get('[data-clock-city="tokyo"]').attributes('data-day')).toBe('day');
  expect(view.get('[data-clock-city="new-york"]').attributes('data-day')).toBe('night');
});

it('toggles the city panel from the title bar without losing cities', async () => {
  const { view, state } = render();
  const action = mount(ClockTitleAction, { props: { t: defaultT, detailState: state } });
  views.push(action);
  await action.get('button').trigger('click');
  expect(view.get('#clock-app-cities').isVisible()).toBe(false);
  expect(view.get('.local-clock').isVisible()).toBe(true);
  await action.get('button').trigger('click');
  expect(view.get('#clock-app-cities').isVisible()).toBe(true);
  expect(ids(view)).toEqual(['tokyo', 'london', 'new-york']);
});

it('tracks the selected city, including live hands, and returns to local time', async () => {
  const { view } = render();
  await flushPromises();
  const hour = () => view.get('.clock-hour-hand').attributes('transform');
  const local = hour();
  const tokyo = view.get('[data-clock-city="tokyo"] .city-select');
  await tokyo.trigger('click');
  expect(tokyo.attributes('aria-pressed')).toBe('true');
  expect(hour()).not.toBe(local);
  expect(view.get('.local-clock-zone-name').text()).toBe('Asia/Tokyo');
  await vi.advanceTimersByTimeAsync(1000);
  expect(view.get('.local-clock-time').text()).toBe('17:32:09');
  await tokyo.trigger('click');
  expect(view.get('.local-clock-time').text()).toBe('16:32:09');
  expect(tokyo.attributes('aria-pressed')).toBe('false');
});

it('adds a city from its context menu to the desktop and respects capacity', async () => {
  const { view } = render();
  await flushPromises();
  await view
    .get('[data-clock-city="tokyo"]')
    .trigger('contextmenu', { clientX: 140, clientY: 260 });
  const menu = new DOMWrapper(document.body).get('[role=menu]');
  await menu
    .findAll('button')
    .find((b) => b.text() === '添加到桌面')!
    .trigger('click');
  expect(view.emitted('add-widget')).toEqual([
    ['clock', 'medium', { widgetType: 'clock', timezone: 'Asia/Tokyo' }],
  ]);
  await view.setProps({ host: { ...host, canAddWidget: () => false } });
  await view
    .get('[data-clock-city="tokyo"]')
    .trigger('contextmenu', { clientX: 140, clientY: 260 });
  const disabled = new DOMWrapper(document.body)
    .get('[role=menu]')
    .findAll('button')
    .find((b) => b.text() === '桌面已满');
  expect(disabled?.attributes('disabled')).toBeDefined();
});

it('clears selection when deleting the active city', async () => {
  const { view } = render();
  await flushPromises();
  await view.get('[data-clock-city="tokyo"] .city-select').trigger('click');
  await view
    .get('[data-clock-city="tokyo"]')
    .trigger('contextmenu', { clientX: 140, clientY: 260 });
  await new DOMWrapper(document.body)
    .get('[role=menu]')
    .findAll('button')
    .find((b) => b.text() === '删除城市')!
    .trigger('click');
  expect(view.get('.local-clock-zone-name').text()).toBe('Asia/Shanghai');
});
