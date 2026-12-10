import type { WallpaperEffects } from '@/domain/wallpaper';

export function wallpaperMediaStyle(effects: WallpaperEffects) {
  return {
    filter: `brightness(${effects.brightness / 100}) blur(${effects.blur}px)`,
    objectFit: effects.fit === 'center' ? ('none' as const) : effects.fit,
    top: `-${effects.blur * 4}px`,
    left: `-${effects.blur * 4}px`,
    right: 'auto',
    bottom: 'auto',
    width: `calc(100% + ${effects.blur * 8}px)`,
    height: `calc(100% + ${effects.blur * 8}px)`,
    transform: 'scale(1.02)',
  };
}
