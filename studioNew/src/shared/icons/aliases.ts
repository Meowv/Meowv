import { APP_ICON_NAMES, type AppIconName } from './registry/apps';
import { isUiIconName, type UiIconName } from './registry/ui';

const APP_ALIASES = {
  gear: 'settings',
  '⚙': 'settings',
  globe: 'explore',
  '🌍': 'explore',
  'sun-cloud': 'weather',
  '🌤': 'weather',
  '📅': 'calendar',
  '🕐': 'clock',
  '🧮': 'calculator',
  notebook: 'notes',
  '📝': 'notes',
  timer: 'countdown',
  '⏱': 'countdown',
  flame: 'trending',
  '🔥': 'trending',
  image: 'wallpapers',
  '📁': 'folder',
  'app-default': 'default',
  box: 'default',
  '📦': 'default',
  '◈': 'default',
  '🏠': 'house',
  '🐙': 'github',
  '📺': 'bilibili',
} as const satisfies Record<string, AppIconName | UiIconName>;

function hasKey<T extends object>(table: T, key: PropertyKey): key is keyof T {
  return Object.hasOwn(table, key);
}

/** 已保存的应用标识和 Emoji 在读取时解析，布局记录继续使用原值。 */
export function resolveAppIcon(value?: string): AppIconName | UiIconName {
  const name = (value ?? '').trim().replace(/\uFE0F/g, '');
  if (isAppIconName(name)) return name;
  if (hasKey(APP_ALIASES, name)) return APP_ALIASES[name];
  return isUiIconName(name) ? name : 'default';
}

export function isAppIconName(name: string): name is AppIconName {
  return (APP_ICON_NAMES as readonly string[]).includes(name);
}
