import { WEATHER_ICON_NAMES, type WeatherIconName } from './types';
import { isUiIconName, type UiIconName } from './registry/ui';

/**
 * 探索分类 → 图标。键与 i18n 的 `explore.cat_*` 同构（分类名小写）。
 * 后端 `preset-catalog.json` 里的 icon 字段仍是 Emoji，只作为数据保留，不再参与渲染。
 */
const CATEGORY_ICONS: Record<string, UiIconName> = {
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
  office: 'briefcase',
  'cloud storage': 'cloud',
  icons: 'shapes',
  'icon design': 'pen-tool',
  graphics: 'image',
  fonts: 'type',
  creative: 'palette',
  'ui design': 'layout',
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
  writing: 'writing',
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
  security: 'shield-lock',
  frontend: 'browser',
  backend: 'server',
  'mobile dev': 'smartphone',
  'data science': 'bar-chart',
  'game dev': 'gamepad',
  'open source': 'git-branch',
  api: 'api',
  marketing: 'megaphone',
  freelance: 'briefcase',
  '3d & ar': 'cube',
  'no-code': 'puzzle',
  lifestyle: 'coffee',
  reading: 'book-open',
  gaming: 'gamepad',
};

// 线上目录仍可能发送旧的图标名，按分类只更新已知的旧映射。
const CATEGORY_ALIASES: Record<string, string> = {
  office: 'file-text',
  'cloud storage': 'hard-drive',
  'ui design': 'layout-grid',
  writing: 'pen-line',
  security: 'lock',
  frontend: 'brush',
  'open source': 'github',
  api: 'plug',
  freelance: 'house',
  lifestyle: 'bell',
};

export function categoryIcon(name: string, icon?: string): UiIconName {
  const category = name.trim().toLowerCase();
  const raw = (icon ?? '').trim();
  if (isUiIconName(raw) && raw !== CATEGORY_ALIASES[category]) return raw;
  return Object.hasOwn(CATEGORY_ICONS, category) ? CATEGORY_ICONS[category]! : 'globe';
}

/**
 * 天气图标。后端目前只给 Emoji（`WeatherPayload.icon`），这里做一次映射；
 * 拿到未知值或空值时按 condition 文本兜底，最后退回 `cloudy`。
 */
const WEATHER_ICONS: Record<string, WeatherIconName> = {
  '☀': 'clear-day',
  '🌙': 'clear-night',
  '🌤': 'partly-cloudy',
  '⛅': 'partly-cloudy',
  '☁': 'cloudy',
  '🌫': 'fog',
  '🌦': 'drizzle',
  '🌧': 'rain',
  '🌨': 'snow',
  '❄': 'snow',
  '⛈': 'thunderstorm',
  '🌡': 'thermometer',
};

export function weatherIcon(icon: string | undefined, condition?: string): WeatherIconName {
  const raw = (icon ?? '').trim();
  // 预览数据直接写图标名；后端仍返回 Emoji，走下面的映射表。
  if ((WEATHER_ICON_NAMES as readonly string[]).includes(raw)) return raw as WeatherIconName;
  const emoji = raw.replace(/\uFE0F/g, '');
  if (Object.hasOwn(WEATHER_ICONS, emoji)) return WEATHER_ICONS[emoji]!;
  const text = condition ?? '';
  if (/雷/.test(text) || /thunder/i.test(text)) return 'thunderstorm';
  if (/雨夹雪/.test(text) || /sleet|freezing rain/i.test(text)) return 'sleet';
  if (/雪/.test(text) || /snow/i.test(text)) return 'snow';
  if (/毛毛雨/.test(text) || /drizzle/i.test(text)) return 'drizzle';
  if (/雨/.test(text) || /rain|shower/i.test(text)) return 'rain';
  if (/雾/.test(text) || /fog/i.test(text)) return 'fog';
  if (/阴/.test(text) || /overcast/i.test(text)) return 'cloudy';
  if (/云/.test(text) || /cloud/i.test(text)) return 'partly-cloudy';
  if (/晴/.test(text) || /clear|sunny/i.test(text)) return 'clear-day';
  return 'cloudy';
}

/** WMO weather interpretation codes returned by Open-Meteo. */
export function weatherIconFromCode(
  code: number | null | undefined,
  isDay = true,
): WeatherIconName {
  switch (code) {
    case 0:
      return isDay ? 'clear-day' : 'clear-night';
    case 1:
    case 2:
      return isDay ? 'partly-cloudy' : 'partly-cloudy-night';
    case 3:
      return 'cloudy';
    case 45:
    case 48:
      return 'fog';
    case 51:
    case 53:
    case 55:
      return 'drizzle';
    case 56:
    case 57:
    case 66:
    case 67:
      return 'freezing-rain';
    case 61:
    case 63:
    case 65:
    case 80:
    case 81:
    case 82:
      return 'rain';
    case 71:
    case 73:
    case 75:
    case 77:
    case 85:
    case 86:
      return 'snow';
    case 95:
    case 96:
    case 99:
      return 'thunderstorm';
    default:
      return 'unknown';
  }
}
