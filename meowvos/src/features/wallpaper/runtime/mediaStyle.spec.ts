import { expect, it } from 'vitest';
import { DEFAULT_WALLPAPER_EFFECTS } from '@/domain/wallpaper';
import { wallpaperMediaStyle } from './mediaStyle';

it('expands blurred media from the top-left without an over-constrained right edge', () => {
  expect(wallpaperMediaStyle({ ...DEFAULT_WALLPAPER_EFFECTS, blur: 10 })).toMatchObject({
    top: '-40px',
    left: '-40px',
    right: 'auto',
    bottom: 'auto',
    width: 'calc(100% + 80px)',
    height: 'calc(100% + 80px)',
    transform: 'scale(1.02)',
  });

  expect(wallpaperMediaStyle({ ...DEFAULT_WALLPAPER_EFFECTS, blur: 30 })).toMatchObject({
    top: '-120px',
    left: '-120px',
    width: 'calc(100% + 240px)',
    height: 'calc(100% + 240px)',
  });
});
