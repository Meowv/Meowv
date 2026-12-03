import type { IconName } from './types';
import type { WidgetType } from '@/domain/widget';
import { GLYPHS } from './glyphs';

/** Widget 类型 → 图标。与 `meta.icon` 的取值保持一致。 */
const WIDGET_ICONS: Record<WidgetType, IconName> = {
  weather: 'sun-cloud',
  calendar: 'calendar',
  clock: 'clock',
  calculator: 'calculator',
  stickyNote: 'notebook',
  countdown: 'timer',
  githubTrending: 'github',
  bilibiliHot: 'bilibili',
  weiboHot: 'flame',
};

export function widgetIcon(type: WidgetType): IconName {
  return WIDGET_ICONS[type];
}

/**
 * 探索分类 → 图标。键与 i18n 的 `explore.cat_*` 同构（分类名小写）。
 * 后端 `preset-catalog.json` 里的 icon 字段仍是 Emoji，只作为数据保留，不再参与渲染。
 */
const CATEGORY_ICONS: Record<string, IconName> = {
  video: 'film',
  live: 'tv',
  ai: 'sparkles',
  news: 'newspaper',
  social: 'message-circle',
  developer: 'code',
  shopping: 'shopping-cart',
  music: 'music',
  tools: 'wrench',
  design: 'palette',
  popular: 'star',
  bioinformatics: 'dna',
  cloud: 'cloud',
  office: 'file-text',
  'cloud storage': 'hard-drive',
  icons: 'shapes',
  'icon design': 'pen-tool',
  graphics: 'image',
  fonts: 'type',
  creative: 'palette',
  'ui design': 'layout-grid',
  colors: 'droplet',
  extensions: 'puzzle',
  blogs: 'pen-line',
  'design systems': 'ruler',
  tutorials: 'graduation-cap',
  'search engine': 'search',
  email: 'mail',
  finance: 'banknote',
  education: 'graduation-cap',
  travel: 'plane',
  food: 'utensils',
  health: 'heart-pulse',
  sports: 'trophy',
  'real estate': 'building',
  automotive: 'car',
  job: 'briefcase',
  government: 'landmark',
  photography: 'camera',
  anime: 'tv',
  cryptocurrency: 'bitcoin',
  science: 'flask',
  writing: 'pen-line',
  podcast: 'mic',
  startup: 'rocket',
  legal: 'scale',
  pets: 'paw',
  fashion: 'shirt',
  kids: 'baby',
  agriculture: 'wheat',
  environment: 'leaf',
  logistics: 'package',
  telecom: 'smartphone',
  map: 'map',
  weather: 'sun-cloud',
  forum: 'messages',
  wiki: 'book-open',
  'cloud service': 'cloud',
  hosting: 'server',
  database: 'database',
  devops: 'terminal',
  security: 'lock',
  frontend: 'brush',
  backend: 'server',
  'mobile dev': 'smartphone',
  'data science': 'bar-chart',
  'game dev': 'gamepad',
  'open source': 'github',
  api: 'plug',
  marketing: 'megaphone',
  freelance: 'house',
  '3d & ar': 'cube',
  'no-code': 'puzzle',
  lifestyle: 'bell',
  reading: 'book-open',
  gaming: 'gamepad',
};

/**
 * 探索分类 → 图标。
 *
 * 后端 `preset-catalog.json` 的 `icon` 现在直接是图标名，优先采用；线上已有的运行文件
 * 可能仍是 Emoji，此时按分类名回退到本地映射（键与 i18n 的 `explore.cat_*` 同构）。
 * 两处都匹配不上才退回通用图标。
 */
export function categoryIcon(name: string, icon?: string): IconName {
  const raw = (icon ?? '').trim();
  if (raw && Object.prototype.hasOwnProperty.call(GLYPHS, raw)) return raw as IconName;
  return CATEGORY_ICONS[name.trim().toLowerCase()] ?? 'globe';
}

/**
 * 天气图标。后端目前只给 Emoji（`WeatherPayload.icon`），这里做一次映射；
 * 拿到未知值或空值时按 condition 文本兜底，最后退回 `cloudy`。
 */
const WEATHER_ICONS: Record<string, IconName> = {
  '☀️': 'clear-day',
  '🌙': 'clear-night',
  '🌤️': 'partly-cloudy',
  '⛅': 'partly-cloudy',
  '☁️': 'cloudy',
  '🌫️': 'fog',
  '🌦️': 'drizzle',
  '🌧️': 'rain',
  '🌨️': 'snow',
  '❄️': 'snow',
  '⛈️': 'thunderstorm',
  '🌡️': 'thermometer',
};

export function weatherIcon(icon: string | undefined, condition?: string): IconName {
  const raw = (icon ?? '').trim();
  // 预览数据直接写图标名；后端仍返回 Emoji，走下面的映射表。
  if (raw && Object.prototype.hasOwnProperty.call(GLYPHS, raw)) return raw as IconName;
  const mapped = raw ? WEATHER_ICONS[raw] : undefined;
  if (mapped) return mapped;
  const text = condition ?? '';
  if (/雷/.test(text) || /thunder/i.test(text)) return 'thunderstorm';
  if (/雪/.test(text) || /snow/i.test(text)) return 'snow';
  if (/雨/.test(text) || /rain|drizzle|shower/i.test(text)) return 'rain';
  if (/雾/.test(text) || /fog/i.test(text)) return 'fog';
  if (/阴/.test(text) || /overcast/i.test(text)) return 'cloudy';
  if (/云/.test(text) || /cloud/i.test(text)) return 'partly-cloudy';
  return 'cloudy';
}
