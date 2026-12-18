import type { DesktopItem, DesktopLayout, DesktopPosition, WidgetSize } from '@/domain/desktop';
import type { WidgetConfig, WidgetType } from '@/domain/widget';

function widget(
  id: string,
  title: string,
  widgetType: WidgetType,
  widgetSize: WidgetSize,
  options: { position?: DesktopPosition; config?: WidgetConfig } = {},
): DesktopItem {
  const item: DesktopItem = {
    id,
    type: 'widget',
    title,
    widgetType,
    widgetSize,
    widgetConfig: (options.config ?? { widgetType }) as DesktopItem['widgetConfig'],
  };
  if (options.position) item.position = options.position;
  return item;
}

function link(
  id: string,
  title: string,
  url: string,
  position?: DesktopPosition,
  icon = '',
): DesktopItem {
  const item: DesktopItem = { id, type: 'link', title, url, icon };
  if (position) item.position = position;
  return item;
}

function folder(
  id: string,
  title: string,
  children: DesktopItem[],
  position?: DesktopPosition,
): DesktopItem {
  const item: DesktopItem = { id, type: 'folder', title, children };
  if (position) item.position = position;
  return item;
}

// Only used for new or explicitly reset desktops. Saved layouts are read as stored.
const DEFAULT_PAGES: DesktopItem[][] = [
  [
    widget('widget-weibo-hot-default', 'WeiboHot', 'weiboHot', 'large', {
      position: { col: 0, row: 0 },
    }),
    widget('widget-music-default', 'Music', 'music', 'medium', {
      position: { col: 4, row: 0 },
      config: { widgetType: 'music', variant: 'artwork' },
    }),
    widget('widget-weather-default', 'Weather', 'weather', 'medium', {
      position: { col: 6, row: 0 },
    }),
    widget('widget-calendar-default', 'Calendar', 'calendar', 'medium', {
      position: { col: 8, row: 0 },
      config: { widgetType: 'calendar', variant: 'date' },
    }),
    widget('widget-clock-default', 'Clock', 'clock', 'mini', {
      position: { col: 0, row: 2 },
    }),
    link('default-blog', '阿星𝑷𝒍𝒖𝒔', 'https://meowv.com/blog/', { col: 1, row: 2 }, 'https://meowv.com/favicon.png'),
    link('default-github', 'GitHub', 'https://github.com', { col: 2, row: 2 }),
    folder(
      'default-folder-ai',
      'AI 工具',
      [
        link('default-chatgpt', 'ChatGPT', 'https://chatgpt.com'),
        link('default-claude', 'Claude', 'https://claude.ai'),
        link('default-deepseek', 'DeepSeek', 'https://chat.deepseek.com'),
        link('default-gemini', 'Gemini', 'https://gemini.google.com'),
      ],
      { col: 3, row: 2 },
    ),
  ],
];

export function createDefaultLayout(): DesktopLayout {
  return { pages: structuredClone(DEFAULT_PAGES) };
}
