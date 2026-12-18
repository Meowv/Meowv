import type { AppIconName } from '@/shared/icons/types';
import { isDesktopPosition, type DesktopItem, type DesktopLayout } from './desktop';

export const SETTINGS_APP_ID = 'app-settings';
export const WIDGETS_APP_ID = 'app-widgets';
export const APPS_APP_ID = 'app-apps';

function app<Id extends string, Icon extends AppIconName>(
  id: Id,
  icon: Icon,
  title: string,
  titleKey: string,
  windowId: string,
  search: readonly string[],
  showInLauncher = true,
) {
  return { id, icon, title, titleKey, windowId, search, showInLauncher, type: 'app' as const };
}

const settings = app(SETTINGS_APP_ID, 'settings', 'Settings', 'desktop.settings', 'settings', [
  'shezhi',
  'sz',
  'preferences',
  '偏好',
]);
const explore = app('app-explore', 'explore', 'Explore', 'explore.title', 'explore', [
  'shoucangjia',
  'scj',
  'bookmarks',
  '网址',
  '探索',
]);
const wallpaper = app('app-wallpaper', 'wallpapers', 'Wallpaper', 'wallpaper.title', 'wallpaper', [
  'bizhi',
  'bz',
  'wallpapers',
  '背景',
]);
const widgets = app(WIDGETS_APP_ID, 'widgets', '小组件', 'desktop.widgets', 'widgets', [
  'xiaozujian',
  'xzj',
  'widgets',
  '组件',
]);
const notes = app('app-notes', 'notes', 'Stickies', 'notes.title', 'notes', [
  'bianjian',
  'bj',
  'notes',
  '笔记',
  '便签',
]);
const apps = app(
  APPS_APP_ID,
  'apps',
  'Apps',
  'desktop.apps',
  'apps',
  ['yingyongchengxu', 'yycx'],
  false,
);

export const APP_REGISTRY = [
  apps,
  settings,
  explore,
  wallpaper,
  widgets,
  notes,
  app('app-clock', 'clock', 'Clock', 'widget.clock', 'clock', ['shizhong', 'sz', '时间', '时区']),
  app('app-weather', 'weather', 'Weather', 'widget.weather', 'weather', [
    'tianqi',
    'tq',
    '预报',
    '气温',
  ]),
  app('app-calendar', 'calendar', 'Calendar', 'widget.calendar', 'calendar', [
    'rili',
    'rl',
    '日期',
    '月历',
  ]),
  app('app-calculator', 'calculator', 'Calculator', 'widget.calculator', 'calculator', [
    'jisuanqi',
    'jsq',
    '计算',
  ]),
  app('app-radio', 'radio', 'Radio', 'radio.title', 'radio', ['dianta', 'dt', 'radio', '广播']),
  app('app-music', 'music', 'Music', 'music.title', 'music', ['yinyue', 'yy', 'music', '歌曲']),
  app('app-books', 'books', 'Books', 'books.title', 'books', [
    'yuedu',
    'yd',
    '书架',
    '电子书',
    'PDF',
    'EPUB',
  ]),
  app('app-markdown', 'markdown', 'Markdown', 'markdown.title', 'markdown', [
    'md',
    '文档',
    '编辑器',
  ]),
  app('app-preview', 'preview', 'Preview', 'preview.title', 'preview', [
    'yulan',
    'yl',
    '图片',
    '视频',
    '音频',
    '本地文件',
    '文件信息',
  ]),
  app('app-camera', 'camera', 'Camera', 'camera.title', 'camera', [
    'shexiangtou',
    'sxt',
    '小米',
    '监控',
  ]),
  app('app-mermaid', 'mermaid', 'Mermaid', 'mermaid.title', 'mermaid', [
    'liuchengtu',
    '时序图',
    '图表',
    'mmd',
  ]),
  app('app-mind', 'mind', 'Mind', 'mind.title', 'mind', ['siweidaotu', '脑图', '大纲']),
  app('app-whiteboard', 'whiteboard', 'Whiteboard', 'whiteboard.title', 'whiteboard', [
    'baiban',
    'excalidraw',
    'draw',
    '画板',
  ]),
  app('app-chat', 'chat', 'Chat', 'chat.title', 'chat', ['liaotian', 'lt', '聊天室', '消息']),
] as const;

export type SystemApp = (typeof APP_REGISTRY)[number];
const appsById = new Map<string, SystemApp>(
  APP_REGISTRY.map((definition) => [definition.id, definition]),
);

export function getSystemApp(id: string): SystemApp | undefined {
  return appsById.get(id);
}

export function appShortcut({ id, icon, title }: SystemApp): DesktopItem {
  return { id, icon, title, type: 'app' };
}

export const SETTINGS_APP = appShortcut(settings);
export const EXPLORE_APP = appShortcut(explore);
export const WALLPAPER_APP = appShortcut(wallpaper);
export const WIDGETS_APP = appShortcut(widgets);
export const NOTES_APP = appShortcut(notes);

/** 新建和重置桌面使用的入口。 */
export const SYSTEM_APPS = [
  SETTINGS_APP,
  EXPLORE_APP,
  WALLPAPER_APP,
  WIDGETS_APP,
  NOTES_APP,
] as const;

export function isSystemAppId(id: unknown): boolean {
  return typeof id === 'string' && appsById.has(id);
}

export function isSystemApp(item: { id?: unknown; type?: unknown }): boolean {
  return item.type === 'app' && isSystemAppId(item.id);
}

/** 清理已有快捷入口，保留页码和网格坐标。缺少快捷入口是有效的用户配置。 */
export function withSystemApps(layout: DesktopLayout): DesktopLayout {
  const found = new Set<string>();
  function visit(items: DesktopItem[], topLevel: boolean): DesktopItem[] {
    let changed = false;
    const next = items.flatMap((item) => {
      const definition = getSystemApp(item.id);
      if (definition) {
        const app = appShortcut(definition);
        if (!topLevel || found.has(item.id)) {
          changed = true;
          return [];
        }
        found.add(item.id);
        const position = isDesktopPosition(item.position) ? item.position : undefined;
        if (
          item.type === 'app' &&
          item.title === app.title &&
          item.icon === app.icon &&
          Object.keys(item).every((key) => key === 'position' || Object.hasOwn(app, key)) &&
          item.position === position
        )
          return [item];

        changed = true;
        return [position ? { ...app, position } : { ...app }];
      }
      const children = item.children && visit(item.children, false);
      if (children === item.children) return [item];
      changed = true;
      return [{ ...item, children }];
    });
    return changed ? next : items;
  }
  const pages = layout.pages.map((page) => visit(page, true));
  return pages.every((page, index) => page === layout.pages[index]) ? layout : { pages };
}
