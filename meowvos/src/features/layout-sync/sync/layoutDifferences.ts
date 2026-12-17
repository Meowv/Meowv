import type { DesktopItem, DesktopLayout } from '@/domain/desktop';
import { getSystemApp } from '@/domain/systemApps';
import { allItems } from '@/features/desktop';
import { getWidgetDefinition } from '@/features/widgets';
import type { SyncConflict } from './types';

type Translate = (key: string, params?: Record<string, string | number>) => string;

// 只展示注册名称，不暴露用户标题、网址、组件配置或内部标识。
function label(item: DesktopItem, t: Translate): string {
  if (item.type === 'app') return t(getSystemApp(item.id)?.titleKey ?? 'sync.otherApp');
  if (item.type === 'widget') {
    const definition = getWidgetDefinition(item.widgetType);
    return definition
      ? t('sync.widget', { name: t(definition.meta.labelKey) })
      : t('sync.otherWidget');
  }
  if (item.type === 'folder') return t('sync.folder');
  if (item.type === 'link') return t('sync.link');
  return t('sync.otherItem');
}

export function layoutDifferences(conflict: SyncConflict, t: Translate) {
  const delta = new Map<string, number>();
  function count(layout: DesktopLayout | null, direction: number) {
    if (!layout) return;
    for (const item of allItems(layout)) {
      const name = label(item, t);
      delta.set(name, (delta.get(name) ?? 0) + direction);
    }
  }
  count(conflict.local, 1);
  count(conflict.remote.layout, -1);

  function extra(direction: number) {
    return [...delta]
      .filter(([, n]) => n * direction > 0)
      .map(([name, n]) => (Math.abs(n) === 1 ? name : `${name} × ${Math.abs(n)}`))
      .join('、');
  }
  return [
    { title: t('sync.localData'), count: conflict.localCount, extra: extra(1) },
    { title: t('sync.cloudData'), count: conflict.remoteCount, extra: extra(-1) },
  ];
}
