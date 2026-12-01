import type { DesktopItem, DesktopLayout } from '@/types/desktop'
import bgWebp from '../styles/wallpapers/bg.webp'
import bg2Webp from '../styles/wallpapers/bg2.webp'

/**
 * Default desktop for a first-time user.
 *
 * Transcribed from `layoutStore.ts` `defaultDesktopItems` + `defaultDock`, **minus the `aiAgent`
 * widget** (PRD §3.1). That is the only difference: the ChatGPT / DeepSeek / Claude / Gemini
 * entries are ordinary website shortcuts and stay.
 *
 * There is no Dock bar any more, so the system app that used to live in `defaultDock` is a page
 * item here and `dock` stays empty: everything a new user sees is on the page.
 *
 * Item ids are kept byte-identical to the original so an imported layout and a default layout use
 * the same keys, and so `docs/baseline/fixtures/default-layout-v1.json` remains a valid expected
 * value (22 items after migration).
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

/** System apps use the `app-` prefix; the original's flat-format migration relied on it. */
const SYSTEM_APPS: readonly DesktopItem[] = [
  { id: 'app-explore', type: 'app', title: 'Explore', icon: '🌍' },
]

const DEFAULT_DESKTOP_ITEMS: readonly DesktopItem[] = [
  // Row 1 — six medium widgets plus the tall GitHub Trending panel.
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

  // Popular sites.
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

  // The one system app that used to sit in the Dock.
  ...SYSTEM_APPS,
]

/** Fresh copy of the default layout. Deep-cloned so callers cannot mutate the constant. */
export function createDefaultLayout(): DesktopLayout {
  return {
    pages: [structuredClone(DEFAULT_DESKTOP_ITEMS) as DesktopItem[]],
    dock: [],
  }
}

/**
 * Built-in wallpapers. Imported as Vite assets so studioNew has no dependency on the source
 * project's `public/wallpapers/*` files (which are not part of this app's output).
 */
export const BUILTIN_WALLPAPERS: readonly string[] = [bgWebp, bg2Webp]

/** Default wallpaper asset: the purple-pink ocean image, not the CSS gradient. */
export const DEFAULT_WALLPAPER: string = BUILTIN_WALLPAPERS[0]!

/** Indices are persistent IDs. Append new built-ins while preserving the existing order. */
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
