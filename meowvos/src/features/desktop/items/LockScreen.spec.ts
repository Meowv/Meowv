import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import LockScreen from './LockScreen.vue';

const mounted: VueWrapper[] = [];

function mountLock(avatarUrl?: string | null, timeZone?: string | null): VueWrapper {
  const wrapper = mount(LockScreen, {
    props: { sharedWallpaper: true, language: 'zh', unlockLabel: '解锁', avatarUrl, timeZone },
  });
  mounted.push(wrapper);
  return wrapper;
}

afterEach(() => {
  while (mounted.length) mounted.pop()?.unmount();
});

it('shows the account avatar above the unlock chevron only when one is provided', () => {
  const withAvatar = mountLock('blob:avatar');
  const image = withAvatar.get('img');
  expect(image.attributes('src')).toBe('blob:avatar');
  expect(image.attributes('alt')).toBe('');

  expect(mountLock(null).find('img').exists()).toBe(false);
  expect(mountLock().find('img').exists()).toBe(false);
});

it('renders the clock and date in the configured time zone', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-07T23:30:00Z'));
    const tokyo = mountLock(null, 'Asia/Tokyo');
    expect(tokyo.get('.meowv-os-lock-time').text()).toBe('08:30');
    expect(tokyo.get('.meowv-os-lock-date').text()).toContain('12月8日');

    const losAngeles = mountLock(null, 'America/Los_Angeles');
    expect(losAngeles.get('.meowv-os-lock-time').text()).toBe('15:30');
    expect(losAngeles.get('.meowv-os-lock-date').text()).toContain('12月7日');
  } finally {
    vi.useRealTimers();
  }
});
