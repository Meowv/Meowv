import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import LockScreen from './LockScreen.vue';

const mounted: VueWrapper[] = [];

function mountLock(avatarUrl?: string | null): VueWrapper {
  const wrapper = mount(LockScreen, {
    props: { sharedWallpaper: true, language: 'zh', unlockLabel: '解锁', avatarUrl },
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
