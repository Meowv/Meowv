import { afterEach, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { shallowRef } from 'vue';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { defaultT } from '@/i18n';
import { bucket, createPoetrySession, readPoem, sample, landscapeSample } from './poetry';
import { poetryDefinition } from './definition';
import PoetryCard from './PoetryCard.vue';
import PoetryDetail from './PoetryDetail.vue';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function setup() {
  const backend = new MemoryStorageAdapter();
  const scope = (userId: string | null) =>
    new ScopedStorage(backend, { userId, serverOrigin: 'https://example.test' });
  return { guest: scope(null), account: scope('reader') };
}
function reply(data: unknown) {
  return new Response(JSON.stringify({ status: 'success', data }), { status: 200 });
}
it('keeps one night across midnight and uses the configured local time', () => {
  const slot = (iso: string) =>
    bucket(Date.parse('2026-07-' + iso + 'Z'), 'period', 'Asia/Shanghai');
  expect(slot('01T13:00')).toBe(slot('01T21:59'));
  expect(slot('01T22:00')).not.toBe(slot('01T21:59'));
  expect(new Set(['01T22:00', '02T03:00', '02T09:00', '02T13:00'].map(slot)).size).toBe(4);
  expect(bucket(0, 'manual')).toBe(bucket(Date.now(), 'manual'));
  expect(bucket(0, 'hourly', 'UTC')).not.toBe(bucket(3600000, 'hourly', 'UTC'));
  expect(bucket(0, 'daily', 'UTC')).toBe(bucket(3600000, 'daily', 'UTC'));
});
it('normalizes configs and excludes untrusted response fields', () => {
  expect(poetryDefinition.meta.icon).toBe('poetry');
  expect(poetryDefinition.gallery?.presets?.map((option) => option.size)).toEqual([
    'medium',
    'medium',
    'large',
  ]);
  const config = poetryDefinition.config;
  expect(
    config.normalize?.({ widgetType: 'poetry', variant: 'bad', refresh: 'bad' } as never),
  ).toEqual(config.default?.());
  expect(config.backupErrorField?.({ refresh: 'unknown' })).toBe('refresh');
  expect(config.backupErrorField?.({ variant: 'vertical', refresh: 'manual' })).toBeUndefined();
  expect(readPoem({ ...sample, origin: { ...sample.origin, content: [{}] } })).toBeUndefined();
  expect(readPoem({ ...sample, ipAddress: 'private', token: 'private' })).toEqual(sample);
});
it('deduplicates simultaneous loads, reuses the token, and keeps the last poem offline', async () => {
  const { guest } = setup();
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply('client'))
    .mockResolvedValueOnce(reply(landscapeSample))
    .mockRejectedValueOnce(new Error('offline'));
  vi.stubGlobal('fetch', request);
  const session = createPoetrySession(guest);
  await Promise.all([session.refresh('period'), session.refresh('period')]);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1]?.[1]).toMatchObject({
    headers: { 'X-User-Token': 'client' },
    credentials: 'omit',
  });
  const reload = createPoetrySession(guest);
  await reload.refresh('period');
  expect(request).toHaveBeenCalledTimes(2);
  await reload.refresh('manual', undefined, true);
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[2]?.[0]).toMatch(/sentence$/);
  expect(reload.state.failed).toBe(true);
  expect(reload.state.poem).toEqual(landscapeSample);
});
it('isolates favorites and leaves them intact if a write fails', async () => {
  const { guest, account } = setup();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const first = createPoetrySession(guest);
  await first.toggle(sample);
  const restored = createPoetrySession(guest);
  const other = createPoetrySession(account);
  await Promise.all([restored.refresh('period'), other.refresh('period')]);
  expect(restored.state.favorites).toEqual([sample]);
  expect(other.state.favorites).toEqual([]);
  vi.spyOn(guest, 'setJson').mockRejectedValueOnce(new Error('quota'));
  await expect(restored.toggle(sample)).rejects.toThrow('quota');
  expect(restored.state.favorites).toHaveLength(1);
  await restored.toggle(sample);
  expect(restored.state.favorites).toHaveLength(0);
});
it('keeps previews offline, pauses hidden cards and shares the visible recommendation with details', async () => {
  const { guest } = setup();
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply('client'))
    .mockResolvedValueOnce(
      reply({ ...landscapeSample, origin: { ...landscapeSample.origin, translate: ['示例译文'] } }),
    )
    .mockResolvedValueOnce(reply(sample));
  vi.stubGlobal('fetch', request);
  const global = { provide: { [BOOT_RESULT_KEY as symbol]: { scopeStorage: shallowRef(guest) } } };
  const props = {
    language: 'zh',
    t: defaultT,
    item: { id: 'poem', type: 'widget', title: '', widgetType: 'poetry', widgetSize: 'medium' },
    size: 'medium',
  } as const;
  const card = mount(PoetryCard, { global, props: { ...props, preview: true } });
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  try {
    await flushPromises();
    expect(card.find('button').exists()).toBe(false);
    expect(request).not.toHaveBeenCalled();
    await card.setProps({ preview: false });
    await flushPromises();
    expect(request).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    const detail = mount(PoetryDetail, {
      global,
      props: {
        ...props,
        host: { canAddWidget: () => true, addWidget: vi.fn(), updateConfig: vi.fn() },
      },
    });
    try {
      await flushPromises();
      expect(request).toHaveBeenCalledTimes(2);
      expect(detail.get('mark').text()).toBe(landscapeSample.content);
      await detail.get('footer button').trigger('click');
      expect(detail.text()).toContain('示例译文');
      await detail.get('footer [aria-pressed="false"]').trigger('click');
      await flushPromises();
      expect(card.get('button[aria-label="取消收藏"]').attributes('aria-pressed')).toBe('true');
      await card.get('button[aria-label="换一句"]').trigger('click');
      await flushPromises();
      expect(detail.get('mark').text()).toBe(sample.content);
      expect(detail.text()).not.toContain('示例译文');
    } finally {
      detail.unmount();
    }
  } finally {
    card.unmount();
  }
});

it('renews a rejected recommendation token, retaining the previous display on invalid data', async () => {
  const { guest } = setup();
  await guest.set('poetry.token', 'expired');
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'error', errCode: 2002 }), { status: 400 }),
    )
    .mockResolvedValueOnce(reply('new-client'))
    .mockResolvedValueOnce(reply({}))
    .mockResolvedValueOnce(reply(landscapeSample));
  vi.stubGlobal('fetch', fetcher);
  const session = createPoetrySession(guest);
  await session.refresh('manual');
  expect(await guest.get('poetry.token')).toBeNull();
  await session.refresh('manual', undefined, true);
  expect(session.state.poem).toEqual(sample);
  expect(session.state.failed).toBe(true);
  await session.refresh('manual', undefined, true);
  expect(session.state.failed).toBe(false);
  expect(session.state.poem).toEqual(landscapeSample);
  expect(fetcher.mock.calls.map(([url]) => url.split('/').pop())).toEqual([
    'sentence',
    'token',
    'sentence',
    'sentence',
  ]);
});
