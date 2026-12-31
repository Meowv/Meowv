import type { WallpaperContent, WallpaperDevice } from '@/domain/wallpaper';
export type { WallpaperContent, WallpaperDevice };

export interface WallpaperCategory {
  id: number;
  name: string;
  level: 1 | 2;
  parentId: number | null;
  deviceType: WallpaperDevice;
  contentType: WallpaperContent;
  sortOrder: number;
}

export interface WallpaperItem {
  id: number;
  title: string | null;
  tags: string[];
  author: string | null;
  deviceType: WallpaperDevice;
  contentType: WallpaperContent;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  remoteCreatedAt: string | null;
  coverUrl: string | null;
  previewVideoUrl: string | null;
  thumbnailUrl?: string | null;
  applicationUrl?: string | null;
}

export interface WallpaperCursor {
  remoteCreatedAt: string | null;
  id: number | null;
}

export interface WallpaperQuery {
  device: WallpaperDevice;
  content: WallpaperContent;
  categoryId: number | null;
  keyword: string | null;
  cursor: WallpaperCursor | null;
  pageSize: number;
}

export interface WallpaperPageResult {
  items: WallpaperItem[];
  nextCursor: WallpaperCursor | null;
  hasMore: boolean;
}

export interface WallpaperRandomQuery {
  devices: WallpaperDevice[];
  contents: WallpaperContent[];
  categoryIds?: number[];
  favoriteIds?: number[];
  excludeIds: number[];
  recentIds: number[];
  avoidRepeat: boolean;
}

export type WallpaperRequest =
  | { action: 'categories'; payload: { device: WallpaperDevice; content: WallpaperContent } }
  | { action: 'query'; payload: WallpaperQuery }
  | { action: 'details'; payload: number[] }
  | { action: 'random'; payload: WallpaperRandomQuery };

export type WallpaperWorkerRequest = WallpaperRequest & { id: string };

export interface WallpaperWorkerResponse {
  id: string;
  ok: boolean;
  data?: unknown;
  error?: string;
  errorKey?: string;
  params?: Record<string, string | number>;
}
