import { studioApi } from '@/core/api';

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

export type IconKind = 'glyph' | 'image' | 'letter';

export interface ResolvedIcon {
  kind: IconKind;
  text: string;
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

/** Resolves glyphs, image URLs and deterministic letter tiles. */
export function resolveIcon(item: IconSource, faviconBaseUrl = ''): ResolvedIcon {
  const fallbackText = item.title || item.url || 'Untitled';
  const seed = item.url || item.title;
  const color = item.iconColor || fallbackColor(seed);

  if (item.type === 'app') {
    return { kind: 'glyph', text: item.icon || '📦', color };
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

export function folderPreviewNodes(children: IconSource[]): IconSource[] {
  const out: IconSource[] = [];
  const visit = (nodes: IconSource[]): void => {
    for (const node of nodes) {
      if (out.length >= 9) return;
      const nested = (node as IconSource & { children?: IconSource[] }).children;
      if (node.type === 'folder' && nested) visit(nested);
      else if (node.type === 'app' || node.icon || node.url) out.push(node);
    }
  };
  visit(children);
  return out.slice(0, 9);
}

/** Shared Studio favicon endpoint. */
export function getFaviconBaseUrl(): string {
  return studioApi.catalog.faviconBaseUrl();
}
