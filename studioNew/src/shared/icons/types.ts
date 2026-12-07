import type { AppIconName } from './registry/apps';
import type { UiIconName } from './registry/ui';

export type { AppIconName, UiIconName };
export type SystemIconName =
  | 'preferences'
  | 'wallpaper'
  | 'lock'
  | 'dock'
  | 'stage'
  | 'window-close'
  | 'window-minimize'
  | 'window-fullscreen';

export const WEATHER_ICON_NAMES = [
  'clear-day',
  'clear-night',
  'partly-cloudy',
  'partly-cloudy-night',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'snow',
  'sleet',
  'freezing-rain',
  'unknown',
  'thunderstorm',
  'thermometer',
] as const;

export type WeatherIconName = (typeof WEATHER_ICON_NAMES)[number];
