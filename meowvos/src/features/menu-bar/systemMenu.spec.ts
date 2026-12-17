import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import { systemMenuEntries } from './systemMenu';

it('builds a system menu with semantic icons and grouped dividers', () => {
  const entries = systemMenuEntries(defaultT, false);

  expect(entries).toEqual([
    { id: 'about-system', label: '关于 Meowv OS', icon: 'info' },
    { id: 'settings', label: '系统设置', icon: 'settings', divider: true },
    { id: 'apps', label: '应用程序', icon: 'apps' },
    { id: 'starter-guide', label: '新手引导', icon: 'book-open' },
    { id: 'lock', label: '锁定', icon: 'lock', divider: true },
    { id: 'login', label: '登录 / 注册', icon: 'login' },
  ]);
});

it('switches the last entry to logout for an authenticated user', () => {
  const entries = systemMenuEntries(defaultT, true);

  expect(entries.at(-1)).toEqual({ id: 'logout', label: '退出', icon: 'logout' });
});
