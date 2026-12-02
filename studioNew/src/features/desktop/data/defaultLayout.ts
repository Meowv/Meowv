import type { DesktopItem, DesktopLayout } from '@/types/desktop'
import bgWebp from '../styles/wallpapers/bg.webp'
import bg2Webp from '../styles/wallpapers/bg2.webp'

/** 首次打开桌面时显示的组件、网站和系统入口。 */

const widget = (
  id: string,
  title: string,
  widgetType: DesktopItem['widgetType'],
  widgetSize: DesktopItem['widgetSize'],
  widgetConfig?: DesktopItem['widgetConfig'],
): DesktopItem => ({
  id,
  type: 'widget',
  title,
  widgetType,
  widgetSize,
  widgetConfig: widgetConfig ?? ({ widgetType } as DesktopItem['widgetConfig']),
})

const link = (id: string, title: string, url: string): DesktopItem => ({
  id,
  type: 'link',
  title,
  url,
  icon: '',
})

/** 系统应用使用 `app-` 前缀；原实现的扁平格式迁移依赖它。 */
const SYSTEM_APPS: readonly DesktopItem[] = [
  { id: 'app-explore', type: 'app', title: 'Explore', icon: '🌍' },
]

const DEFAULT_DESKTOP_ITEMS: readonly DesktopItem[] = [
  // 第一行 — 六个中等组件加一个高条目 GitHub Trending。
  widget('widget-weather-default', 'Weather', 'weather', 'medium'),
  widget('widget-calendar-default', 'Calendar', 'calendar', 'medium'),
  widget('widget-clock-default', 'Clock', 'clock', 'medium'),
  widget('widget-stickyNote-default', 'StickyNote', 'stickyNote', 'medium', {
    widgetType: 'stickyNote',
    content: '',
    color: 'yellow',
  }),
  widget('widget-weibo-hot-default', 'Weibo Hot', 'weiboHot', 'medium'),
  widget('widget-github-trending-default', 'GitHub Trending', 'githubTrending', 'tall'),

  // 常用网站。
  link('default-google', 'Google', 'https://www.google.com'),
  link('default-youtube', 'YouTube', 'https://www.youtube.com'),
  link('default-github', 'GitHub', 'https://github.com'),
  link('default-bilibili', 'Bilibili', 'https://www.bilibili.com'),
  link('default-chatgpt', 'ChatGPT', 'https://chat.openai.com'),
  link('default-deepseek', 'DeepSeek', 'https://chat.deepseek.com'),
  link('default-claude', 'Claude', 'https://claude.ai'),
  link('default-gemini', 'Gemini', 'https://gemini.google.com'),
  link('default-zhihu', '知乎', 'https://www.zhihu.com'),
  link('default-baidu', '百度', 'https://www.baidu.com'),
  link('default-douyin', '抖音', 'https://www.douyin.com'),
  link('default-gmail', 'Gmail', 'https://mail.google.com'),
  link('default-notion', 'Notion', 'https://www.notion.so'),
  link('default-twitter', 'X', 'https://x.com'),
  link('default-reddit', 'Reddit', 'https://www.reddit.com'),
  link('default-wikipedia', 'Wikipedia', 'https://www.wikipedia.org'),

  // 系统入口。
  ...SYSTEM_APPS,
]

/** 默认布局的全新副本；深拷贝，调用方无法修改常量。 */
export function createDefaultLayout(): DesktopLayout {
  return {
    pages: [structuredClone(DEFAULT_DESKTOP_ITEMS) as DesktopItem[]],
  }
}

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
