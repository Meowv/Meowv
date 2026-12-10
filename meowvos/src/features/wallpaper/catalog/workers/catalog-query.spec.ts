import { expect, it } from 'vitest';
import type { WallpaperCategory } from '../types';
import { filterCategories } from './catalog-query';

const category = (
  id: number,
  deviceType: WallpaperCategory['deviceType'],
  contentType: WallpaperCategory['contentType'],
): WallpaperCategory => ({
  id,
  name: String(id),
  level: 1,
  parentId: null,
  deviceType,
  contentType,
  sortOrder: id,
});

const categories = [
  category(1, 'desktop', 'static'),
  category(2, 'desktop', 'dynamic'),
  category(3, 'mobile', 'static'),
  category(4, 'mobile', 'dynamic'),
];

it('keeps only categories for the requested device and content type', () => {
  expect(filterCategories(categories, 'desktop', 'static').map((item) => item.id)).toEqual([1]);
  expect(filterCategories(categories, 'desktop', 'dynamic').map((item) => item.id)).toEqual([1, 2]);
  expect(filterCategories(categories, 'mobile', 'static').map((item) => item.id)).toEqual([3]);
  expect(filterCategories(categories, 'mobile', 'dynamic').map((item) => item.id)).toEqual([3, 4]);
});
