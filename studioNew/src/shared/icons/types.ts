import type { AppIconName } from './registry/apps';
import type { UiIconName } from './registry/ui';

export type { AppIconName, UiIconName };
export type SystemIconName =
  | 'preferences'
  | 'wallpaper'
  | 'dock'
  | 'stage'
  | 'window-close'
  | 'window-minimize'
  | 'window-fullscreen';

export const WEATHER_ICON_NAMES = [
  'clear-day',
  'clear-night',
  'partly-cloudy',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'snow',
  'sleet',
  'thunderstorm',
  'thermometer',
] as const;

export type WeatherIconName = (typeof WEATHER_ICON_NAMES)[number];
