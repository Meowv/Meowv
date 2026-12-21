import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { shallowRef, nextTick } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { defaultT } from '@/i18n';
import { fishConfig, woodenFishDefinition } from './definition';
import WoodenFishWidget from './WoodenFishWidget.vue';

const audio = vi.hoisted(() => ({ play: vi.fn(), systemMuted: () => false }));
vi.mock('./woodenFishAudio', () => ({ useWoodenFishAudio: vi.fn(() => audio) }));
import { useWoodenFishAudio } from './woodenFishAudio';
const props = {
  item: {
    id: 'fish',
    type: 'widget',
    title: '电子木鱼',
    widgetType: 'woodenFish',
    widgetSize: 'medium',
  },
  language: 'zh',
  size: 'medium',
  t: defaultT,
} as const;
const backend = new MemoryStorageAdapter();
const scope = (userId: string | null) =>
  new ScopedStorage(backend, { userId, serverOrigin: 'https://example.test' });
const scopeStorage = shallowRef(scope(null));
const global = { provide: { [BOOT_RESULT_KEY as symbol]: { scopeStorage } } };
afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it('only accepts the two preferences and offers a single direct-use card', () => {
  const def = woodenFishDefinition;
  expect(def.layout.sizes).toEqual(['medium']);
  expect(def.detail).toBeUndefined();
  expect(def.appId).toBeUndefined();
  expect(def.meta.icon).toBe('woodenFish');
  expect(def.interaction).toEqual({ interactive: true, contextMenuEdit: false });
  expect(def.config.fields).toBeUndefined();
  expect(
    fishConfig({
      widgetType: 'woodenFish',
      tone: 'invalid',
      feedback: 'invalid',
      total: 9,
    } as never),
  ).toEqual({ widgetType: 'woodenFish', tone: 'classic', feedback: 'merit' });
  expect(def.config.backupErrorField?.({ tone: 'bad' })).toBe('tone');
  expect(def.config.backupErrorField?.({ feedback: 'bad' })).toBe('feedback');
  expect(def.config.backupErrorField?.({ tone: 'soft', feedback: 'off' })).toBeUndefined();
});
it('does not initialize storage or audio for previews', async () => {
  const get = vi.spyOn(backend, 'get');
  const view = mount(WoodenFishWidget, { global, props: { ...props, preview: true } });
  try {
    expect(view.get('.count').text()).toContain('36');
    expect(view.findAll('button:disabled')).toHaveLength(3);
    await flushPromises();
    expect(get).not.toHaveBeenCalled();
    expect(useWoodenFishAudio).not.toHaveBeenCalled();
  } finally {
    view.unmount();
  }
});
it('shares counts across hosts while keeping sounds, labels and counter views independent', async () => {
  const a = mount(WoodenFishWidget, { global, props });
  const b = mount(WoodenFishWidget, { global, props: { ...props, surface: 'center' } });
  try {
    await flushPromises();
    await b.get('.sound').trigger('click');
    expect(b.get('.sound').attributes('aria-pressed')).toBe('false');
    expect(a.get('.sound').attributes('aria-pressed')).toBe('true');
    await b.get('.count').trigger('click');
    expect(b.get('.count').text()).toContain('累计');
    expect(a.get('.count').text()).toContain('今日');
    for (let i = 0; i < 20; i++) await a.get('.strike').trigger('click');
    expect(audio.play).toHaveBeenCalledTimes(20);
    expect(a.findAll('.merit')).toHaveLength(3);
    expect(b.findAll('.merit')).toHaveLength(0);
    expect(b.get('.count strong').text()).toBe('20');
    await b.get('.strike').trigger('click');
    expect(a.get('.count strong').text()).toBe('21');
    scopeStorage.value = scope('reader');
    await nextTick();
    expect(a.get('.count strong').text()).toBe('0');
    expect(b.get('.sound').attributes('aria-pressed')).toBe('true');
  } finally {
    a.unmount();
    b.unmount();
  }
});
it('ignores non-primary, cancelled, moved and inert interactions', async () => {
  const view = mount(WoodenFishWidget, { global, props });
  const hit = view.get('.strike');
  try {
    await flushPromises();
    await hit.trigger('click', { button: 2 });
    await hit.trigger('pointerdown', {
      isPrimary: true,
      button: 2,
      pointerId: 2,
      clientX: 0,
      clientY: 0,
    });
    expect(hit.classes()).not.toContain('pressed');
    await hit.trigger('pointerup', { pointerId: 2, clientX: 0, clientY: 0 });
    await hit.trigger('pointerdown', {
      isPrimary: true,
      button: 0,
      pointerId: 1,
      clientX: 0,
      clientY: 0,
    });
    expect(hit.classes()).toContain('pressed');
    await hit.trigger('pointermove', { pointerId: 1, clientX: 30, clientY: 0 });
    expect(hit.classes()).not.toContain('pressed');
    await hit.trigger('pointerup', { pointerId: 1, clientX: 0, clientY: 0 });
    await hit.trigger('click', { detail: 1 });
    for (const selector of ['.count', '.sound']) {
      await view.get(selector).trigger('pointerdown', {
        isPrimary: true,
        button: 0,
        pointerId: 3,
        clientX: 0,
        clientY: 0,
      });
      expect(hit.classes()).not.toContain('pressed');
      await view.get(selector).trigger('pointerup', { pointerId: 3, clientX: 0, clientY: 0 });
    }
    await hit.trigger('pointercancel');
    await hit.trigger('click', { detail: 1 });
    view.element.setAttribute('inert', '');
    await hit.trigger('click');
    expect(audio.play).not.toHaveBeenCalled();
    expect(view.get('.count strong').text()).toBe('0');
  } finally {
    view.unmount();
  }
});
