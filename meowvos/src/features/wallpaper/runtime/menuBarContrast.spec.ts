import { expect, it } from 'vitest';
import {
  sampledWallpaperForeground,
  wallpaperColorPixel,
  menuStripForeground,
} from './wallpaperAppearance';

it('uses the full strip on narrow screens', () => {
  const dark = wallpaperColorPixel('#111111');
  const light = wallpaperColorPixel('#ffffff');
  expect(menuStripForeground([dark, light, light, light, dark], 390, 5)).toBe('dark');
});

it('picks the stronger foreground for dark and bright samples and ignores isolated extremes', () => {
  const dark = wallpaperColorPixel('#000000');
  const light = wallpaperColorPixel('#ffffff');
  expect(sampledWallpaperForeground([dark])).toBe('light');
  expect(sampledWallpaperForeground([light])).toBe('dark');
  expect(sampledWallpaperForeground([dark, dark, light])).toBe('light');
  expect(sampledWallpaperForeground([dark, light, light])).toBe('dark');
});

it('chooses a single shade based on both ends of each row on a wide screen', () => {
  const dark = wallpaperColorPixel('#111111');
  const light = wallpaperColorPixel('#ffffff');
  const row = [light, dark, dark, dark, dark, light];
  expect(menuStripForeground([...row, ...row], 1440, 6)).toBe('dark');
  expect(menuStripForeground([dark, light, light, light, light, dark], 1440, 6)).toBe('light');
});
