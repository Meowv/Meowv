/**
 * 拟物图标名。所有内置图标都从这里取，禁止在组件里写 Emoji 或裸字形。
 * 用户自己为链接设置的图标不走这里（见 `site-icons/icons.ts` 的 glyph 分支）。
 */
export type IconName =
  // 应用与窗口
  | 'globe'
  | 'gear'
  | 'house'
  | 'sun-cloud'
  | 'calendar'
  | 'clock'
  | 'calculator'
  | 'notebook'
  | 'timer'
  | 'github'
  | 'bilibili'
  | 'flame'
  | 'folder'
  | 'box'
  | 'app-default'
  | 'image'
  | 'info'
  | 'layout'
  | 'user'
  | 'dock'
  | 'stage'
  // 状态与操作
  | 'search'
  | 'plug'
  | 'cloud-off'
  | 'flag'
  | 'hourglass'
  | 'check'
  | 'plus'
  | 'backspace'
  | 'star'
  | 'chevron-right'
  // 探索分类
  | 'film'
  | 'tv'
  | 'sparkles'
  | 'newspaper'
  | 'message-circle'
  | 'code'
  | 'shopping-cart'
  | 'music'
  | 'wrench'
  | 'palette'
  | 'dna'
  | 'cloud'
  | 'file-text'
  | 'hard-drive'
  | 'shapes'
  | 'pen-tool'
  | 'type'
  | 'layout-grid'
  | 'droplet'
  | 'puzzle'
  | 'pen-line'
  | 'ruler'
  | 'graduation-cap'
  | 'mail'
  | 'banknote'
  | 'plane'
  | 'utensils'
  | 'heart-pulse'
  | 'trophy'
  | 'building'
  | 'car'
  | 'briefcase'
  | 'landmark'
  | 'camera'
  | 'bitcoin'
  | 'flask'
  | 'mic'
  | 'rocket'
  | 'scale'
  | 'paw'
  | 'shirt'
  | 'baby'
  | 'wheat'
  | 'leaf'
  | 'package'
  | 'smartphone'
  | 'map'
  | 'messages'
  | 'book-open'
  | 'server'
  | 'database'
  | 'terminal'
  | 'lock'
  | 'brush'
  | 'bar-chart'
  | 'gamepad'
  | 'megaphone'
  | 'cube'
  | 'bell'
  // 天气
  | 'clear-day'
  | 'clear-night'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'sleet'
  | 'thunderstorm'
  | 'thermometer';

/** 磁贴配色：上 / 中 / 下三段渐变，外加 glyph 与 glyph 投影色。 */
export interface IconTint {
  /** 顶部亮面 */
  top: string;
  /** 中部主色 */
  mid: string;
  /** 底部暗面 */
  bottom: string;
  /** glyph 颜色，默认纯白 */
  ink?: string;
  /** glyph 投影颜色，默认黑色半透明 */
  shadow?: string;
}
