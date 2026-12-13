import { mount } from '@vue/test-utils';
import { it, expect, vi } from 'vitest';
import { defaultT } from '@/i18n';
import RadioRegions from './RadioRegions.vue';
import RadioStationList from './RadioStationList.vue';
it('pins Chinese regions and searches by name or code', async () => {
  const countries = ['US', 'TW', 'CN', 'MO', 'HK', 'DE'].map((code) => ({ code, stations: 1 }));
  const list = mount(RadioRegions, {
    props: { countries, loading: false, language: 'zh', t: defaultT },
  });
  const rows = () => list.findAll('.radio-scope-country');
  for (const row of rows().slice(0, 4)) await row.trigger('click');
  expect(list.emitted('select')).toEqual([['CN'], ['HK'], ['MO'], ['TW']]);
  const input = list.get('input');
  await input.setValue('中国');
  expect(rows()).toHaveLength(4);
  await input.setValue('Hong Kong');
  expect(rows()).toHaveLength(1);
  await input.setValue('tw');
  await input.trigger('keydown', { key: 'Enter' });
  expect(list.emitted('select')?.at(-1)).toEqual(['TW']);
  list.unmount();
});
it('requests another page near the bottom and disconnects on failure or unmount', async () => {
  const disconnect = vi.fn();
  let intersect = () => {};
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: unknown[]) => void) {
        intersect = () => callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  try {
    const list = mount(RadioStationList, {
      props: {
        stations: [{ uuid: 'a', name: 'A', countryCode: 'CN', isHls: false }],
        phase: 'idle',
        currentUuid: null,
        loading: false,
        hasMore: true,
        t: defaultT,
        language: 'zh',
      },
    });
    await list.vm.$nextTick();
    intersect();
    expect(list.emitted('more')).toHaveLength(1);
    await list.setProps({ loading: true });
    intersect();
    expect(list.emitted('more')).toHaveLength(1);
    await list.setProps({ loading: false, error: 'network' });
    expect(list.find('.radio-sentinel').exists()).toBe(false);
    expect(disconnect).toHaveBeenCalledOnce();
    await list.setProps({ error: undefined });
    list.unmount();
    expect(disconnect).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
