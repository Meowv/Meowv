import { studioApi } from '@/core/api';
import { GLYPHS } from '@/shared/icons/glyphs';
import type { IconName } from '@/shared/icons/types';

export const ICON_FALLBACK_COLORS = [
  '#6d5bd0',
  '#e6793f',
  '#2f9e9e',
  '#2f7ed8',
  '#c94f7c',
  '#3b9d5a',
  '#8a63d2',
  '#d25b5b',
] as const;

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function initialOf(value: string): string {
  const cleaned = value
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '');
  const first = Array.from(cleaned)[0];
  return first ? first.toLocaleUpperCase() : '?';
}

export function fallbackColor(seed: string): string {
  return ICON_FALLBACK_COLORS[hashString(seed || 'fallback') % ICON_FALLBACK_COLORS.length]!;
}

export type IconKind = 'glyph' | 'icon' | 'image' | 'letter';

export interface ResolvedIcon {
  kind: IconKind;
  text: string;
  /** `kind === 'icon'` 时的内置图标名。 */
  icon?: IconName;
  src?: string;
  color: string;
}

export interface IconSource {
  type: string;
  title: string;
  icon?: string;
  iconColor?: string;
  url?: string;
}

/** 旧布局里内置应用存的是 Emoji，读取时映射到图标名，避免历史数据失效。 */
const APP_ICON_ALIAS: Record<string, IconName> = {
  '🌍': 'globe',
  '⚙️': 'gear',
  '🏠': 'house',
  '🌤️': 'sun-cloud',
  '📅': 'calendar',
  '🕐': 'clock',
  '🧮': 'calculator',
  '📝': 'notebook',
  '⏱️': 'timer',
  '🐙': 'github',
  '📺': 'bilibili',
  '🔥': 'flame',
  '📁': 'folder',
  '📦': 'box',
  '◈': 'app-default',
};

function builtinIcon(value: string | undefined): IconName | undefined {
  const raw = (value ?? '').trim();
  if (!raw) return undefined;
  if (Object.prototype.hasOwnProperty.call(GLYPHS, raw)) return raw as IconName;
  return APP_ICON_ALIAS[raw];
}

/** 解析图标字形、图片 URL 与确定的字母磁贴。 */
export function resolveIcon(item: IconSource, faviconBaseUrl = ''): ResolvedIcon {
  const fallbackText = item.title || item.url || '';
  const seed = item.url || item.title;
  const color = item.iconColor || fallbackColor(seed);

  if (item.type === 'app') {
    return { kind: 'icon', icon: builtinIcon(item.icon) ?? 'app-default', text: '', color };
  }

  const custom = item.icon?.trim() ?? '';
  if (custom && !/^https?:\/\//i.test(custom)) {
    return { kind: 'glyph', text: custom, color };
  }
  if (custom) {
    return { kind: 'image', src: custom, text: initialOf(fallbackText), color };
  }
  if (item.url && faviconBaseUrl) {
    const target = `${faviconBaseUrl}${faviconBaseUrl.includes('?') ? '&' : '?'}url=${encodeURIComponent(item.url)}`;
    return { kind: 'image', src: target, text: initialOf(fallbackText), color };
  }
  return { kind: 'letter', text: initialOf(fallbackText), color };
}

export const FOLDER_PREVIEW_LIMIT = 9;

export function folderPreviewNodes<T extends IconSource & { children?: T[] }>(children: T[]): T[] {
  const out: T[] = [];
  const visit = (nodes: T[]): void => {
    for (const node of nodes) {
      if (out.length >= FOLDER_PREVIEW_LIMIT) return;
      if (node.type === 'folder' && node.children) visit(node.children);
      else if (node.type === 'app' || node.icon || node.url) out.push(node);
    }
  };
  visit(children);
  return out;
}

/** Studio 共用的 favicon 接口。 */
export function getFaviconBaseUrl(): string {
  return studioApi.catalog.faviconBaseUrl();
}
