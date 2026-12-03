import type { DesktopItem, DesktopLayout } from '@/domain/desktop'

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
