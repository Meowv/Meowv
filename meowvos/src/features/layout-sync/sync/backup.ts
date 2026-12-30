import { readStickyNoteConfig } from '@/domain/widget';
import {
  DESKTOP_LIMITS,
  FOLDER_SIZES,
  isDesktopPosition,
  type DesktopItem,
  type DesktopLayout,
} from '@/domain/desktop';
import { isSystemApp } from '@/domain/systemApps';
import { getWidgetDefinition } from '@/features/widgets';
import type { WidgetSize } from '@/domain/desktop';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';

type BackupResult = { layout: DesktopLayout; itemCount: number } | { errorPath: string };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cleanItem(value: unknown): DesktopItem {
  const item = value as DesktopItem;
  let next = item;
  if (next.type === 'widget' && next.widgetConfig && 'type' in next.widgetConfig) {
    const { type: _legacy, ...widgetConfig } = next.widgetConfig as unknown as Record<
      string,
      unknown
    >;
    next = { ...next, widgetConfig: widgetConfig as unknown as DesktopItem['widgetConfig'] };
  }
  if (Array.isArray(next.children)) {
    const children = next.children.map(cleanItem);
    if (children.some((child, index) => child !== next.children![index]))
      next = { ...next, children };
  }
  return next;
}

/** 去掉旧版写入小组件配置里的冗余 type 字段，导出与导入共用同一份清理规则。 */
export function stripLegacyWidgetConfigs(layout: DesktopLayout): DesktopLayout {
  const pages = layout.pages.map((page) => {
    const items = page.map(cleanItem);
    return items.some((item, index) => item !== page[index]) ? items : page;
  });
  return pages.some((page, index) => page !== layout.pages[index]) ? { pages } : layout;
}

export function readLayoutBackup(raw: unknown): BackupResult {
  if (
    !record(raw) ||
    !record(raw.layout) ||
    !Array.isArray(raw.layout.pages) ||
    raw.layout.pages.length === 0 ||
    raw.layout.pages.length > DESKTOP_LIMITS.maxPages
  ) {
    return { errorPath: 'layout.pages' };
  }

  if (
    new TextEncoder().encode(JSON.stringify(raw.layout)).byteLength >
    DESKTOP_LIMITS.maxLayoutJsonBytes
  )
    return { errorPath: 'layout' };
  const ids = new Set<string>();
  let count = 0;
  const keys = new Set([
    'id',
    'type',
    'title',
    'url',
    'icon',
    'iconColor',
    'children',
    'widgetType',
    'widgetSize',
    'widgetConfig',
    'widgetOpacity',
    'position',
  ]);
  function itemError(value: unknown, path: string, depth: number): string | null {
    if (!record(value) || depth > DESKTOP_LIMITS.maxFolderDepth) return path;
    const extra = Object.keys(value).find((key) => !keys.has(key));
    if (extra) return path + '.' + extra;
    if (typeof value.id !== 'string' || !value.id || value.id.length > 128 || ids.has(value.id))
      return path + '.id';
    if (!isSystemApp(value) && ++count > DESKTOP_LIMITS.maxItems) return path + '.id';
    if (typeof value.title !== 'string' || value.title.length > 256) return path + '.title';
    if (!['link', 'app', 'folder', 'widget'].includes(String(value.type))) return path + '.type';
    if (
      (value.type === 'link' || value.url !== undefined) &&
      (!isAllowedLinkUrl(value.url) || String(value.url).length > 4096)
    )
      return path + '.url';
    if (value.icon !== undefined && (typeof value.icon !== 'string' || value.icon.length > 8192))
      return path + '.icon';
    if (value.iconColor !== undefined && typeof value.iconColor !== 'string')
      return path + '.iconColor';
    if (
      value.widgetOpacity !== undefined &&
      (!Number.isInteger(value.widgetOpacity) ||
        Number(value.widgetOpacity) < 0 ||
        Number(value.widgetOpacity) > 100)
    )
      return path + '.widgetOpacity';
    if (
      value.position !== undefined &&
      (depth !== 1 ||
        !isDesktopPosition(value.position) ||
        Object.keys(value.position).length !== 2)
    )
      return path + '.position';
    if (
      value.type === 'folder' &&
      value.widgetSize !== undefined &&
      !FOLDER_SIZES.includes(value.widgetSize as WidgetSize)
    )
      return path + '.widgetSize';
    if (value.type === 'widget') {
      const definition = getWidgetDefinition(value.widgetType);
      if (!definition) return path + '.widgetType';
      if (
        value.widgetSize !== undefined &&
        !definition.layout.sizes.includes(value.widgetSize as WidgetSize) &&
        !definition.layout.legacySizes?.includes(value.widgetSize as WidgetSize)
      )
        return path + '.widgetSize';
      if (
        definition.type === 'stickyNote' &&
        !readStickyNoteConfig(value.widgetConfig, value.widgetSize as WidgetSize)
      )
        return path + '.widgetConfig';
      if (value.widgetConfig !== undefined) {
        const config = value.widgetConfig;
        if (!record(config) || config.widgetType !== definition.type) return path + '.widgetConfig';
        const legacyType = config.type;
        if (legacyType !== undefined && legacyType !== definition.type)
          return path + '.widgetConfig';
        const fields = new Set([
          'widgetType',
          ...(definition.config.backupKeys ??
            definition.config.fields?.map((field) => field.key) ??
            []),
        ]);
        if (
          Object.entries(config).some(
            ([key, v]) =>
              (key !== 'type' && !fields.has(key)) ||
              (typeof v !== 'string' && !definition.config.backupStructuredKeys?.includes(key)),
          )
        )
          return path + '.widgetConfig';
        const errorField = definition.config.backupErrorField?.(config);
        if (errorField) return path + '.widgetConfig.' + errorField;
      }
    }
    ids.add(value.id);
    if (value.children === undefined) return null;
    if (value.type !== 'folder' || !Array.isArray(value.children)) return path + '.children';
    return listError(value.children, path + '.children', depth + 1);
  }

  function listError(values: unknown[], path: string, depth: number): string | null {
    for (const [index, item] of values.entries()) {
      const error = itemError(item, `${path}[${index}]`, depth);
      if (error) return error;
    }
    return null;
  }

  for (const [index, page] of raw.layout.pages.entries()) {
    const path = `layout.pages[${index}]`;
    if (!Array.isArray(page)) return { errorPath: path };
    const error = listError(page, path, 1);
    if (error) return { errorPath: error };
  }

  const pages = raw.layout.pages.map((page: unknown[]) => [...page] as DesktopItem[]);
  return { layout: stripLegacyWidgetConfigs({ pages }), itemCount: ids.size };
}
