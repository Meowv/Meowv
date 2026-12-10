import { expect, it } from 'vitest';
import { defaultWallpaperConfig, wallpaperUrlIsAllowed } from '@/domain/wallpaper';
import { restoreWallpaper } from './persistence';
import { wallpaperFile } from './media';
import {
  prepareCatalog,
  queryPreparedCatalogs,
  type CatalogItem,
} from '../catalog/workers/catalog-query';

it('always makes the lock screen follow the desktop wallpaper', () => {
  const stored = defaultWallpaperConfig({ kind: 'color', color: '#334455' });
  stored.lockScreen.followDesktop = false;
  stored.lockScreen.independent.source = { kind: 'color', color: '#998877' };
  const restored = restoreWallpaper(stored);
  expect(restored.lockScreen.followDesktop).toBe(true);
  expect(restored.lockScreen.independent.source).toEqual(stored.lockScreen.independent.source);
});

it('rejects insecure and credentialed wallpaper URLs', () => {
  expect(wallpaperUrlIsAllowed('http://example.test/new.webp')).toBe(false);
  expect(wallpaperUrlIsAllowed('https://person:password@example.test/wallpaper.webp')).toBe(false);
  expect(wallpaperUrlIsAllowed('blob:https://example.test/foo')).toBe(false);
});

it('preserves supported original media bytes and rejects unsupported file types', () => {
  const video = new File(['video'], 'fixture.webm', { type: 'video/webm' });
  expect(wallpaperFile(video)).toEqual({ blob: video, mediaType: 'video' });
  expect(() => wallpaperFile(new File(['html'], 'fixture.html', { type: 'text/html' }))).toThrow(
    'format',
  );
});

it('keeps device and content strict and pages through undated results', () => {
  const entries: CatalogItem[] = [3, 2, 1].map((id) => ({
    id,
    title: 'Sky',
    tags: [],
    author: null,
    deviceType: 'desktop',
    contentType: id === 3 ? 'dynamic' : 'static',
    width: null,
    height: null,
    durationSeconds: null,
    remoteCreatedAt: null,
    coverUrl: 'https://example.test/image.webp',
    previewVideoUrl: null,
    categoryIds: [],
  }));
  const catalog = prepareCatalog({
    schemaVersion: 2,
    generatedAt: '',
    deviceType: 'desktop',
    contentType: 'static',
    categories: [],
    items: entries,
  });
  const query = {
    device: 'desktop',
    content: 'static',
    categoryId: null,
    keyword: 'sky',
    cursor: null,
    pageSize: 1,
  } as const;
  const first = queryPreparedCatalogs(catalog, query);
  expect(first.items.map((item) => item.id)).toEqual([2]);
  expect(first.nextCursor).toEqual({ remoteCreatedAt: null, id: 2 });
  expect(
    queryPreparedCatalogs(catalog, { ...query, cursor: first.nextCursor }).items.map(
      (item) => item.id,
    ),
  ).toEqual([1]);
});
