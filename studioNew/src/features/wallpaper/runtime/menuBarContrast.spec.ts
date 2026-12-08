import { expect, it } from 'vitest';
import { wallpaperUsesDarkInk } from './menuBarContrast';

it('keeps the prior video ink near the black and white contrast crossover', () => {
  expect(wallpaperUsesDarkInk(0.18, true)).toBe(true);
  expect(wallpaperUsesDarkInk(0.18, false)).toBe(false);
  expect(wallpaperUsesDarkInk(0.27, false)).toBe(true);
  expect(wallpaperUsesDarkInk(0.09, true)).toBe(false);
});
