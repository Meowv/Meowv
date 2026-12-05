import type { WallpaperEffects } from '@/domain/wallpaper';

export function wallpaperMediaStyle(effects: WallpaperEffects) {
  return {
    filter: `brightness(${effects.brightness / 100}) blur(${effects.blur}px)`,
    objectFit: effects.fit === 'center' ? ('none' as const) : effects.fit,
    inset: `-${effects.blur * 2}px`,
    width: `calc(100% + ${effects.blur * 4}px)`,
    height: `calc(100% + ${effects.blur * 4}px)`,
  };
}
