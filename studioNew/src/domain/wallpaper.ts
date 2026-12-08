export type WallpaperDevice = 'desktop' | 'mobile';
export type WallpaperContent = 'static' | 'dynamic';
export type WallpaperMediaType = 'image' | 'video';

export type WallpaperSource =
  | { kind: 'color'; color: string }
  | { kind: 'remote'; mediaType: WallpaperMediaType; url: string; posterUrl?: string }
  | { kind: 'local'; mediaType: WallpaperMediaType; reference: string; fileName?: string }
  | {
      kind: 'catalog';
      mediaType: WallpaperMediaType;
      wallpaperId: number;
      device: WallpaperDevice;
      url: string;
      posterUrl?: string;
      title?: string;
    }
  | { kind: 'legacy'; reference: string };

export interface WallpaperEffects {
  blur: number;
  brightness: number;
  fit: 'cover' | 'contain' | 'fill' | 'center';
  transition: 'fade' | 'zoom' | 'none';
  playback: 'always' | 'visible' | 'performance';
}

export interface WallpaperProfile {
  source: WallpaperSource;
  effects: WallpaperEffects;
}

export const WALLPAPER_INTERVALS = [1, 5, 10, 15, 30, 60, 120, 360, 720, 1440] as const;

export interface WallpaperAppPreferences {
  mode: 'fixed' | 'random';
  random: {
    scope: 'all' | 'categories' | 'favorites';
    devices: WallpaperDevice[];
    content: WallpaperContent | 'all';
    categoryIds: number[];
    avoidRepeat: boolean;
  };
  schedule: { enabled: boolean; intervalMinutes: number };
  shortcut: { clickCount: 0 | 2 | 3 };
  effects: WallpaperEffects;
}

export interface WallpaperConfig {
  schemaVersion: 1;
  desktop: {
    manager: 'manual' | 'app';
    manual: WallpaperProfile;
    app: { current: WallpaperSource | null; preferences: WallpaperAppPreferences };
  };
  lockScreen: { followDesktop: boolean; independent: WallpaperProfile };
}

export const DEFAULT_WALLPAPER_COLOR = '#11141b';
export const DEFAULT_WALLPAPER_EFFECTS: WallpaperEffects = {
  blur: 0,
  brightness: 100,
  fit: 'cover',
  transition: 'fade',
  playback: 'visible',
};

export function defaultWallpaperConfig(
  source: WallpaperSource = { kind: 'color', color: DEFAULT_WALLPAPER_COLOR },
): WallpaperConfig {
  return {
    schemaVersion: 1,
    desktop: {
      manager: 'manual',
      manual: { source, effects: { ...DEFAULT_WALLPAPER_EFFECTS } },
      app: {
        current: null,
        preferences: {
          mode: 'fixed',
          random: {
            scope: 'all',
            devices: ['desktop'],
            content: 'dynamic',
            categoryIds: [],
            avoidRepeat: true,
          },
          schedule: { enabled: false, intervalMinutes: 30 },
          shortcut: { clickCount: 0 },
          effects: { ...DEFAULT_WALLPAPER_EFFECTS },
        },
      },
    },
    lockScreen: {
      followDesktop: true,
      independent: { source, effects: { ...DEFAULT_WALLPAPER_EFFECTS } },
    },
  };
}

export function wallpaperUrlIsAllowed(value: string, httpsOnly = true): boolean {
  if (!value || value.length > 4096) return false;
  try {
    const url = new URL(value);
    return (
      !url.username &&
      !url.password &&
      (url.protocol === 'https:' || (!httpsOnly && url.protocol === 'http:'))
    );
  } catch {
    return false;
  }
}

export function wallpaperSourceKey(source: WallpaperSource): string {
  switch (source.kind) {
    case 'color':
      return 'color:' + source.color.toLowerCase();
    case 'remote':
      return source.mediaType + ':' + source.url;
    case 'catalog':
      return 'catalog:' + source.wallpaperId;
    case 'legacy':
    case 'local':
      return source.reference;
  }
}
