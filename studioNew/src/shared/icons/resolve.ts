import { isAppIconName, type AppIconName } from './registry/apps';
import { isUiIconName, type UiIconName } from './registry/ui';

/** 布局里存的是字符串，读取时只认已登记的图标名，其余回落到通用图标。 */
export function resolveAppIcon(value?: string): AppIconName | UiIconName {
  const name = (value ?? '').trim();
  if (isAppIconName(name)) return name;
  return isUiIconName(name) ? name : 'default';
}
