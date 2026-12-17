import type { Translate } from '@/i18n';
import type { MenuEntry } from '@/shared/ui/contextMenu';

/** 系统菜单项：分隔位置与图标由功能自己决定，外壳只负责渲染。 */
export function systemMenuEntries(t: Translate, authenticated: boolean): MenuEntry[] {
  return [
    { id: 'about-system', label: t('menuBar.about'), icon: 'info' },
    { id: 'settings', label: t('menuBar.settings'), icon: 'settings', divider: true },
    { id: 'apps', label: t('menuBar.apps'), icon: 'apps' },
    { id: 'starter-guide', label: t('desktop.starter.name'), icon: 'book-open' },
    { id: 'lock', label: t('menuBar.lock'), icon: 'lock', divider: true },
    authenticated
      ? { id: 'logout', label: t('menuBar.logout'), icon: 'logout' }
      : { id: 'login', label: t('auth.loginTab'), icon: 'login' },
  ];
}
