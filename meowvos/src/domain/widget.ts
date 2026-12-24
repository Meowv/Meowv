import { isNoteId } from './note';

export interface WeatherLocationOption {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  admin2?: string;
  country?: string;
  countryCode?: string;
  timezone?: string;
}

export interface WeatherConfig {
  locationMode?: 'auto' | 'manual';
  location?: WeatherLocationOption;
  /** 城市名；为空或缺失表示通过 IP 定位自动检测。 */
  city?: string;
  /** 温度单位。缺失表示使用 provider 默认值（C）。 */
  unit?: 'C' | 'F';
}

export interface CountdownConfig {
  /** ISO 8601 目标时刻。 */
  targetDate: string;
  /** 事件名称，上限为 40 个 Unicode 码点。 */
  eventName: string;
  emoji?: string;
  message?: string;
  background?: string;
  photoId?: string;
  appearance?: 'classic' | 'minimal' | 'flip' | 'ring';
  repeat?: 'none' | 'weekly' | 'monthly' | 'yearly';
  countMode?: 'exact' | 'calendar';
  clockDisplay?: 'show' | 'hide';
  startedAt?: string;
}

interface ClockConfig {
  /** IANA 时区 ID；为空或无效时跟随全局时区，再回退到系统时区。 */
  timezone?: string;
}

export type StickyNoteConfig = { mode: 'single'; noteId: string };

export type CalendarVariant = 'date' | 'month';

export interface WidgetConfigMap {
  poetry: {
    variant?: 'plain' | 'vertical';
    refresh?: 'period' | 'daily' | 'hourly' | 'manual';
  };
  calendar: { variant?: CalendarVariant };
  weather: WeatherConfig;
  weatherDetails: WeatherConfig;
  weatherDaily: WeatherConfig;
  countdown: CountdownConfig;
  clock: ClockConfig;
  stickyNote: StickyNoteConfig;
  woodenFish: { tone?: 'classic' | 'soft'; feedback?: 'merit' | 'plus' | 'off' };
  calculator: Record<never, never>;
  camera: Record<never, never>;
  weiboHot: Record<never, never>;
  radio: { variant?: 'artwork' | 'waveform' };
  music: { variant?: 'artwork' | 'vinyl' | 'daily' };
}

export type WidgetType = keyof WidgetConfigMap;

export type WidgetConfig<T extends WidgetType = WidgetType> = {
  [K in T]: { widgetType: K } & WidgetConfigMap[K];
}[T];

export type WeatherWidgetType = 'weather' | 'weatherDetails' | 'weatherDaily';

export function isWeatherWidgetType(type: WidgetType | undefined): type is WeatherWidgetType {
  return type === 'weather' || type === 'weatherDetails' || type === 'weatherDaily';
}

export function readStickyNoteConfig(
  value: unknown,
  size?: string,
): WidgetConfig<'stickyNote'> | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('widgetType' in value) ||
    value.widgetType !== 'stickyNote' ||
    !('mode' in value)
  )
    return;
  if (
    value.mode === 'single' &&
    ['small', 'medium', 'large'].includes(size ?? 'medium') &&
    'noteId' in value &&
    isNoteId(value.noteId)
  )
    return { widgetType: 'stickyNote', mode: 'single', noteId: value.noteId };
}
