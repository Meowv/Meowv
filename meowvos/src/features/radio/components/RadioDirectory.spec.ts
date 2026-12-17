import { mount } from '@vue/test-utils';
import { it, expect, vi } from 'vitest';
import { defaultT } from '@/i18n';
import { stationRows } from '../format';
import RadioPlayerBar from './RadioPlayerBar.vue';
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
        rows: stationRows(
          [{ uuid: 'a', name: 'A', countryCode: 'CN', isHls: false }],
          'zh',
          defaultT,
        ),
        phase: 'idle',
        currentUuid: null,
        loading: false,
        hasMore: true,
        t: defaultT,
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

const cnr = {
  uuid: 'a',
  name: 'CNR-1 中国之声',
  countryCode: 'CN',
  isHls: false,
  streamUrl: 'https://example.test/stream?token=test',
};
it('distinguishes same-name stations visually and by accessible name, keeping actions on their own UUID', async () => {
  const mp3 = { ...cnr, uuid: 'b', codec: 'MP3', bitrate: 128 };
  const list = mount(RadioStationList, {
    props: {
      rows: stationRows([cnr], 'zh', defaultT),
      phase: 'idle',
      currentUuid: null,
      loading: false,
      hasMore: false,
      t: defaultT,
    },
  });
  expect(list.get('small').text()).toBe('中国');
  await list.setProps({ rows: stationRows([cnr, mp3], 'zh', defaultT) });
  const [first, second] = list.findAll('.radio-row');
  expect(first!.get('small').text()).toBe('中国 · 编码未知');
  expect(second!.get('small').text()).toBe('中国 · MP3 · 128 kbps');
  expect(first!.attributes('aria-label')).toBe('CNR-1 中国之声 · 中国 · 编码未知 · 播放');
  expect(second!.attributes('aria-label')).toBe('CNR-1 中国之声 · 中国 · MP3 · 128 kbps · 播放');
  expect(list.html()).not.toContain('example.test');
  await list.setProps({ currentUuid: 'a', phase: 'error' });
  expect(first!.attributes('aria-label')).toMatch(/编码未知 · 重试$/);
  expect(second!.attributes('aria-label')).toMatch(/128 kbps · 播放$/);
  expect(list.emitted('play')).toBeUndefined();
  await first!.trigger('click');
  await second!.trigger('click');
  expect(list.emitted('play')).toEqual([[cnr], [mp3]]);
  await list.setProps({ currentUuid: 'b', phase: 'buffering' });
  expect(second!.attributes('aria-label')).toMatch(/128 kbps · 取消播放$/);
  await list.setProps({ phase: 'playing' });
  expect(second!.attributes('aria-label')).toMatch(/128 kbps · 暂停$/);
  list.unmount();
});
it('numbers only remaining ties, keeping original order and distinguishing transport and region', () => {
  const rows = stationRows(
    [
      cnr,
      { ...cnr, uuid: 'b', codec: 'UNKNOWN' },
      { ...cnr, uuid: 'c', isHls: true },
      { ...cnr, uuid: 'd', countryCode: 'US' },
      { ...cnr, uuid: 'e', name: 'Other' },
    ],
    'zh',
    defaultT,
  );
  expect(rows.map((row) => row.station.uuid)).toEqual(['a', 'b', 'c', 'd', 'e']);
  expect(rows.map((row) => row.subtitle)).toEqual([
    '来源 1 · 中国 · 编码未知',
    '来源 2 · 中国 · 编码未知',
    '中国 · 编码未知 · HLS',
    '美国 · 编码未知',
    '中国',
  ]);
  expect(new Set(rows.map((row) => row.label)).size).toBe(rows.length);
});
it('shows the selected source on the player and offers explicit interruption recovery without auto-retry', async () => {
  const bar = mount(RadioPlayerBar, {
    props: {
      station: cnr,
      subtitle: '来源 2 · 中国 · 编码未知',
      phase: 'playing',
      order: 'sequential',
      canPrevious: false,
      canNext: true,
      volume: 0.5,
      muted: false,
      t: defaultT,
    },
  });
  expect(bar.get('[role=status]').text()).toContain('来源 2');
  await bar.setProps({ phase: 'error', errorCode: 'media_error' });
  expect(bar.get('[role=status]').text()).toContain('可重试或选择其他电台');
  expect(bar.emitted('toggle')).toBeUndefined();
  await bar.get('button[aria-label="重试"]').trigger('click');
  expect(bar.emitted('toggle')).toHaveLength(1);
  bar.unmount();
});
