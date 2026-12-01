import type { DesktopItem, DesktopLayout } from '@/types/desktop'
import bgWebp from '../styles/wallpapers/bg.webp'
import bg2Webp from '../styles/wallpapers/bg2.webp'

/**
 * 首次使用时的默认桌面。
 *
 * 转录自 `layoutStore.ts` 的 `defaultDesktopItems` + `defaultDock`，**去掉了 `aiAgent` 组件**
 * （PRD §3.1）。这是唯一差异；ChatGPT / DeepSeek / Claude / Gemini 等普通网站快捷方式保留。
 *
 * 不再有 Dock 栏，原来位于 `defaultDock` 的系统应用成为页面项，`dock` 保持为空：
 * 新用户看到的一切都在页面上。
 *
 * 项目 id 与原实现逐字节一致，使导入布局与默认布局使用相同键，
 * 并保证 `docs/baseline/fixtures/default-layout-v1.json` 仍是有效期望值（迁移后 22 项）。
 */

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

  // 原本位于 Dock 的唯一系统应用。
  ...SYSTEM_APPS,
]

/** 默认布局的全新副本；深拷贝，调用方无法修改常量。 */
export function createDefaultLayout(): DesktopLayout {
  return {
    pages: [structuredClone(DEFAULT_DESKTOP_ITEMS) as DesktopItem[]],
    dock: [],
  }
}

/**
 * 内置壁纸。作为 Vite 资源导入，studioNew 不再依赖源项目的
 * `public/wallpapers/*` 文件（它们不属于本应用的产物）。
 */
export const BUILTIN_WALLPAPERS: readonly string[] = [bgWebp, bg2Webp]

/** 默认壁纸资源：紫粉色海洋图片，不是 CSS 渐变。 */
export const DEFAULT_WALLPAPER: string = BUILTIN_WALLPAPERS[0]!

/** 下标即持久 id。新增内置项只能追加，保留既有顺序。 */
export function builtinWallpaperUrl(reference: string): string | undefined {
  const identifier = /^builtin-wallpaper:(\d+)$/.exec(reference)
  if (identifier) return BUILTIN_WALLPAPERS[Number(identifier[1])]
  const legacy = /^\/(?:assets\/|src\/features\/desktop\/styles\/wallpapers\/)(bg2?)(?:-[^/?#]+)?\.webp(?:[?#].*)?$/.exec(reference)
  if (legacy) return BUILTIN_WALLPAPERS[legacy[1] === 'bg2' ? 1 : 0]
  return BUILTIN_WALLPAPERS.find((url) => url === reference)
}

export function builtinWallpaperReference(value: string): string {
  const builtin = builtinWallpaperUrl(value)
  return builtin ? `builtin-wallpaper:${BUILTIN_WALLPAPERS.indexOf(builtin)}` : value
}
