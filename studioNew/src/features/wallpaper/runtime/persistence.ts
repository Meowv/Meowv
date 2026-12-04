import {
  defaultWallpaperConfig,
  wallpaperUrlIsAllowed,
  WALLPAPER_INTERVALS,
  type WallpaperConfig,
  type WallpaperEffects,
  type WallpaperSource,
} from '@/domain/wallpaper';
import { builtinWallpaperReference, builtinWallpaperUrl } from '../builtin';
import { isCloudWallpaper, isLocalWallpaper } from '../wallpaperStorage';

export function migrateWallpaper(value?: string | null): WallpaperConfig {
  const reference = builtinWallpaperReference(typeof value === 'string' ? value.trim() : '');
  if (builtinWallpaperUrl(reference) || isCloudWallpaper(reference))
    return defaultWallpaperConfig({ kind: 'legacy', reference });
  if (isLocalWallpaper(reference))
    return defaultWallpaperConfig({ kind: 'local', mediaType: 'image', reference });
  if (wallpaperUrlIsAllowed(reference, false))
    return defaultWallpaperConfig({ kind: 'remote', mediaType: 'image', url: reference });
  return defaultWallpaperConfig();
}

function choose<T>(value: unknown, values: readonly T[], fallback: T): T {
  return values.includes(value as T) ? (value as T) : fallback;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function effects(value?: Partial<WallpaperEffects>): WallpaperEffects {
  return {
    blur: clamp(value?.blur, 0, 30, 0),
    brightness: clamp(value?.brightness, 30, 150, 100),
    fit: choose(value?.fit, ['cover', 'contain', 'fill', 'center'], 'cover'),
    transition: choose(value?.transition, ['fade', 'zoom', 'none'], 'fade'),
    playback: choose(value?.playback, ['always', 'visible', 'performance'], 'visible'),
  };
}

function source(value?: WallpaperSource | null): WallpaperSource | null {
  switch (value?.kind) {
    case 'color':
      return /^#[a-f\d]{6}$/i.test(value.color) ? value : null;
    case 'legacy':
      return builtinWallpaperUrl(value.reference) || isCloudWallpaper(value.reference)
        ? value
        : null;
    case 'local':
      return ['image', 'video'].includes(value.mediaType) && isLocalWallpaper(value.reference)
        ? value
        : null;
    case 'catalog':
      if (!Number.isSafeInteger(value.wallpaperId) || !['desktop', 'mobile'].includes(value.device))
        return null;
      return ['image', 'video'].includes(value.mediaType) &&
        typeof value.url === 'string' &&
        wallpaperUrlIsAllowed(value.url)
        ? value
        : null;
    case 'remote':
      return ['image', 'video'].includes(value.mediaType) &&
        typeof value.url === 'string' &&
        wallpaperUrlIsAllowed(value.url, false)
        ? value
        : null;
    default:
      return null;
  }
}

export function restoreWallpaper(
  config: WallpaperConfig | null,
  legacy?: string | null,
): WallpaperConfig {
  const defaults = migrateWallpaper(legacy);
  if (config?.schemaVersion !== 1) return defaults;
  const desktop = config.desktop;
  const app = desktop?.app;
  const options = app?.preferences;
  const lock = config.lockScreen;
  const random = options?.random;
  return {
    schemaVersion: 1,
    desktop: {
      manager: desktop?.manager === 'app' && source(app?.current) ? 'app' : 'manual',
      manual: {
        source: source(desktop?.manual?.source) ?? defaults.desktop.manual.source,
        effects: effects(desktop?.manual?.effects),
      },
      app: {
        current: source(app?.current),
        preferences: {
          mode: choose(options?.mode, ['fixed', 'random'], 'fixed'),
          random: {
            scope: choose(random?.scope, ['all', 'categories', 'favorites'], 'all'),
            content: choose(random?.content, ['all', 'static', 'dynamic'], 'dynamic'),
            devices:
              Array.isArray(random?.devices) && random.devices.includes('mobile')
                ? ['desktop', 'mobile']
                : ['desktop'],
            categoryIds: Array.isArray(random?.categoryIds)
              ? random.categoryIds.filter((id) => Number.isSafeInteger(id) && id > 0)
              : [],
            avoidRepeat: random?.avoidRepeat !== false,
          },
          schedule: {
            enabled: options?.schedule?.enabled === true,
            intervalMinutes: choose(options?.schedule?.intervalMinutes, WALLPAPER_INTERVALS, 30),
          },
          shortcut: { clickCount: choose(options?.shortcut?.clickCount, [0, 2, 3], 0) },
          effects: effects(options?.effects),
        },
      },
    },
    lockScreen: {
      followDesktop: lock?.followDesktop !== false,
      independent: {
        source: source(lock?.independent?.source) ?? defaults.lockScreen.independent.source,
        effects: effects(lock?.independent?.effects),
      },
    },
  };
}
