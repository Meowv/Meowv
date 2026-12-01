import { BUILTIN_WALLPAPERS } from '@/features/desktop'

/**
 * 设置窗口展示的静态值。集中在一个模块，避免“关于”页的版本号漂移。
 * 壁纸资源由桌面功能提供。
 */
export const DEFAULTS = {
  version: '1.0.5',
  license: 'AGPL-3.0-or-later',
  /** 桌面功能暴露的内置壁纸（Vite 解析后的 URL）。 */
  builtinWallpapers: BUILTIN_WALLPAPERS,
} as const
