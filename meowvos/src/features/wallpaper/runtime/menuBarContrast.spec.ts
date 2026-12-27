import { expect, it } from 'vitest';
import {
  sampledWallpaperForeground,
  wallpaperColorPixel,
  wallpaperForeground,
} from './wallpaperAppearance';

it('keeps the current foreground between the video switching thresholds', () => {
  expect(wallpaperForeground(0.18, 'dark')).toBe('dark');
  expect(wallpaperForeground(0.18, 'light')).toBe('light');
  expect(wallpaperForeground(0.23, 'light')).toBe('dark');
  expect(wallpaperForeground(0.14, 'dark')).toBe('light');
});

it('picks the stronger foreground for dark and bright samples and ignores isolated extremes', () => {
  const dark = wallpaperColorPixel('#000000');
  const light = wallpaperColorPixel('#ffffff');
  expect(sampledWallpaperForeground([dark])).toBe('light');
  expect(sampledWallpaperForeground([light])).toBe('dark');
  expect(sampledWallpaperForeground([dark, dark, light])).toBe('light');
  expect(sampledWallpaperForeground([dark, light, light])).toBe('dark');
});

it('detects a mixed strip but ignores a single reflection', async () => {
  const { mixedMenuContrast } = await import('./wallpaperAppearance');
  const dark = wallpaperColorPixel('#000000'),
    light = wallpaperColorPixel('#ffffff');
  expect(mixedMenuContrast([...Array(9).fill(dark), light])).toBe(false);
  expect(mixedMenuContrast([...Array(5).fill(dark), ...Array(5).fill(light)])).toBe(true);
});
