import type { DesktopItem, DesktopLayout, WidgetSize } from '@/domain/desktop'
import { SETTINGS_APP } from '@/domain/systemApps'
import type { WidgetType } from '@/domain/widget'

function widget(id: string, title: string, widgetType: WidgetType, widgetSize: WidgetSize): DesktopItem {
  return { id, type: 'widget', title, widgetType, widgetSize, widgetConfig: { widgetType } as DesktopItem['widgetConfig'] }
}

function link(id: string, title: string, url: string): DesktopItem {
  return { id, type: 'link', title, url, icon: '' }
}

function folder(id: string, title: string, children: DesktopItem[]): DesktopItem {
  return { id, type: 'folder', title, children }
}

// Only used for new or explicitly reset desktops. Saved layouts are read as stored.
const DEFAULT_PAGES: DesktopItem[][] = [
  [
    widget('widget-weather-default', 'Weather', 'weather', 'large'),
    widget('widget-calendar-default', 'Calendar', 'calendar', 'medium'),
    widget('widget-clock-default', 'Clock', 'clock', 'medium'),
    folder('default-folder-development', '开发', [
      link('default-github', 'GitHub', 'https://github.com'),
      link('default-notion', 'Notion', 'https://www.notion.so'),
    ]),
    folder('default-folder-ai', 'AI 工具', [
      link('default-chatgpt', 'ChatGPT', 'https://chat.openai.com'),
      link('default-claude', 'Claude', 'https://claude.ai'),
      link('default-deepseek', 'DeepSeek', 'https://chat.deepseek.com'),
      link('default-gemini', 'Gemini', 'https://gemini.google.com'),
    ]),
    link('default-google', 'Google', 'https://www.google.com'),
    { id: 'app-explore', type: 'app', title: 'Explore', icon: 'globe' },
    SETTINGS_APP,
  ],
  [
    widget('widget-github-trending-default', 'GitHub Trending', 'githubTrending', 'tall'),
    widget('widget-weibo-hot-default', 'Weibo Hot', 'weiboHot', 'medium'),
    folder('default-folder-media', '影音', [
      link('default-youtube', 'YouTube', 'https://www.youtube.com'),
      link('default-bilibili', 'Bilibili', 'https://www.bilibili.com'),
      link('default-douyin', '抖音', 'https://www.douyin.com'),
    ]),
    folder('default-folder-reading', '资讯与阅读', [
      link('default-zhihu', '知乎', 'https://www.zhihu.com'),
      link('default-wikipedia', 'Wikipedia', 'https://www.wikipedia.org'),
      link('default-twitter', 'X', 'https://x.com'),
      link('default-reddit', 'Reddit', 'https://www.reddit.com'),
    ]),
    link('default-baidu', '百度', 'https://www.baidu.com'),
    link('default-gmail', 'Gmail', 'https://mail.google.com'),
  ],
]

export function createDefaultLayout(): DesktopLayout {
  return { pages: structuredClone(DEFAULT_PAGES) }
}
