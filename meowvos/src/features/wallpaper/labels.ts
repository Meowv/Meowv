import { defaultT as t } from '@/i18n';
import type { WallpaperItem } from './catalog/types';

export function wallpaperTitle(item: WallpaperItem): string {
  return item.title?.trim() || t('wallpaper.unnamed', { id: item.id });
}

export function wallpaperMetadata(item: WallpaperItem): string {
  const { width, height, title, id, deviceType, contentType } = item;
  const labels = [t('wallpaper.' + deviceType), t('wallpaper.' + contentType)];
  if (width && height && width > 0 && height > 0)
    labels.push(t('wallpaper.resolution', { width, height }));
  // The catalog ID is stable even for entries with identical titles and dimensions.
  if (title?.trim()) labels.push(t('wallpaper.catalogId', { id }));
  return labels.join(' · ');
}
