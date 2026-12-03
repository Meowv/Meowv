import bgWebp from './assets/bg.webp'
import bg2Webp from './assets/bg2.webp'

/**
 * 内置壁纸。作为 Vite 资源导入，studioNew 不再依赖源项目的
 * `public/wallpapers/*` 文件（它们不属于本应用的产物）。
 */
export const BUILTIN_WALLPAPERS: readonly string[] = [bgWebp, bg2Webp]

/** 默认壁纸资源：紫粉色海洋图片，不是 CSS 渐变。 */
export const DEFAULT_WALLPAPER: string = BUILTIN_WALLPAPERS[0]!

/** 壁纸文件在同一标识下可随发布更新。 */
export function builtinWallpaperUrl(reference: string): string | undefined {
  const match = /^builtin-wallpaper:(\d+)$/.exec(reference)
  return match ? BUILTIN_WALLPAPERS[Number(match[1])] : undefined
}

export function builtinWallpaperReference(value: string): string {
  const index = BUILTIN_WALLPAPERS.indexOf(value)
  return index >= 0 ? `builtin-wallpaper:${index}` : value
}
