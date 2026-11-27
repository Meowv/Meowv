import { BUILTIN_WALLPAPERS } from '@/features/desktop'

/**
 * Static values the settings window displays. Kept in one module so the version in the About tab
 * cannot drift. Only local wallpapers are offered — the backend wallpaper service is a Defer item.
 */
export const DEFAULTS = {
  version: '1.0.5',
  license: 'AGPL-3.0-or-later',
  /** Bundled wallpapers (Vite-resolved URLs) exposed by the desktop feature. */
  builtinWallpapers: BUILTIN_WALLPAPERS,
} as const
