import { wallpaperUrlIsAllowed } from '@/domain/wallpaper';
import type { WallpaperItem } from './types';

function allowed(url?: string | null): string | undefined {
  return url && wallpaperUrlIsAllowed(url) ? url : undefined;
}

export function catalogMedia(item: WallpaperItem) {
  const cover = allowed(item.coverUrl);
  const preview = item.contentType === 'dynamic' ? allowed(item.previewVideoUrl) : cover;
  const apply = allowed(item.applicationUrl);
  return {
    thumbnail: allowed(item.thumbnailUrl) ?? cover,
    cover,
    preview,
    apply: apply ?? preview,
  };
}
