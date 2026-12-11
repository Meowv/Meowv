import type { ControlSize } from '@/domain/controlCenter';
import { DOCK_MAGNIFICATION, DOCK_SIZE } from '@/domain/dock';
import { getSystemApp } from '@/domain/systemApps';
import type { useDeviceStore } from '@/features/device';
import type { usePreferencesStore } from '@/features/preferences';
import type { Translate } from '@/i18n';
import type { AppIconName, UiIconName } from '@/shared/icons/types';
import type { MediaSource } from '@/domain/media';

export const controlCategories = [
  'connection',
  'appearance',
  'desktop',
  'wallpaper',
  'utilities',
  'system',
  'apps',
] as const;
type Category = (typeof controlCategories)[number];

export interface ControlHost {
  dynamicWallpaper: boolean;
  wallpaperPaused: boolean;
  wallpaperLoading: boolean;
  toggleWallpaper: () => void;
  nextWallpaper: () => void;
  openApp: (id: string) => void | Promise<void>;
  lock: () => void;
}

export interface ControlContext extends ControlHost {
  preferences: ReturnType<typeof usePreferencesStore>;
  device: ReturnType<typeof useDeviceStore>;
  t: Translate;
}

interface ControlState {
  active?: boolean;
  subtitle?: string;
  icon?: UiIconName;
  pending?: boolean;
}

const compactSizes = ['1x1', '2x1'] as const;
export const appearanceOptions = [
  { id: 'light', label: 'settings.appearance.light', icon: 'sun' },
  { id: 'dark', label: 'settings.appearance.dark', icon: 'moon' },
  { id: 'system', label: 'menuBar.auto', icon: 'adjustments' },
] as const;

type ActionResult = void | Promise<void | boolean>;
type DockSlider = 'dockSize' | 'dockMagnification';

export interface ControlDefinition {
  id: string;
  title: string;
  category: Category;
  kind: 'toggle' | 'action' | 'app' | 'status' | 'selector' | 'slider' | 'media';
  icon: UiIconName;
  appIcon?: AppIconName;
  /** 复合媒体控件的数据源；kind 为 media 时必填。 */
  mediaSource?: MediaSource;
  sizes: readonly ControlSize[];
  defaultSize: ControlSize;
  supportsMenuBar?: boolean;
  keywords?: readonly string[];
  available?: (context: ControlContext) => boolean;
  state?: (context: ControlContext) => ControlState;
  details?: (context: ControlContext) => [string, string][];
  run?: (context: ControlContext) => ActionResult;
  slider?: { key: DockSlider; min: number; max: number; step: number };
}

const onOff = (t: Translate, enabled: boolean) =>
  t(enabled ? 'menuBar.enabled' : 'menuBar.disabled');

function toggle(
  id: string,
  title: string,
  category: Category,
  icon: UiIconName,
  active: (context: ControlContext) => boolean,
  run: NonNullable<ControlDefinition['run']>,
  options: Partial<ControlDefinition> = {},
): ControlDefinition {
  return {
    id,
    title,
    category,
    icon,
    kind: 'toggle',
    sizes: compactSizes,
    defaultSize: '1x1',
    run,
    state: (context) => ({ active: active(context), subtitle: onOff(context.t, active(context)) }),
    ...options,
  };
}

function slider(
  key: DockSlider,
  range: typeof DOCK_SIZE | typeof DOCK_MAGNIFICATION,
): ControlDefinition {
  return {
    id: key,
    title: `controlCenter.${key}`,
    category: 'desktop',
    icon: 'adjustments',
    kind: 'slider',
    sizes: ['4x1'],
    defaultSize: '4x1',
    slider: { key, ...range },
  };
}

function app(id: string, category: Category): ControlDefinition {
  const definition = getSystemApp(id)!;
  return {
    id: definition.windowId,
    title: definition.titleKey,
    category,
    icon: 'apps',
    appIcon: definition.icon,
    kind: 'app',
    keywords: definition.search,
    sizes: compactSizes,
    defaultSize: '2x1',
    run: ({ openApp }) => openApp(definition.windowId),
  };
}

const networkTypes = ['wifi', 'ethernet', 'cellular', 'bluetooth', 'wimax', 'other'];
const networkQualities = ['slow-2g', '2g', '3g', '4g'];

export const controlDefinitions: readonly ControlDefinition[] = [
  {
    id: 'network',
    title: 'menuBar.network',
    category: 'connection',
    icon: 'wifi',
    kind: 'status',
    supportsMenuBar: true,
    sizes: compactSizes,
    defaultSize: '2x1',
    keywords: ['Wi-Fi', 'WiFi'],
    state: ({ device: { network }, t }) => ({
      active: network.online,
      subtitle: t(network.online ? 'menuBar.online' : 'menuBar.offline'),
    }),
    details: ({ device: { network }, t }) => {
      const { type, effectiveType, downlink, rtt, saveData } = network;
      const rows: [string, string | null][] = [
        [
          'networkType',
          type && t(`menuBar.network.${networkTypes.includes(type) ? type : 'unknown'}`),
        ],
        [
          'networkQuality',
          effectiveType && networkQualities.includes(effectiveType)
            ? t(`menuBar.quality.${effectiveType}`)
            : null,
        ],
        ['downlink', downlink === null ? null : `${downlink} Mbps`],
        ['latency', rtt === null ? null : `${rtt} ms`],
        ['saveData', saveData === null ? null : onOff(t, saveData)],
      ];
      return rows.flatMap(([label, value]) =>
        value === null ? [] : [[t(`menuBar.${label}`), value]],
      );
    },
  },
  {
    id: 'battery',
    title: 'menuBar.battery',
    category: 'connection',
    icon: 'adjustments',
    kind: 'status',
    supportsMenuBar: true,
    sizes: compactSizes,
    defaultSize: '2x1',
    available: ({ device }) => !!device.battery,
    state: ({ device, t }) => ({
      subtitle: device.battery
        ? `${Math.round(device.battery.level * 100)}%`
        : t('controlCenter.unavailable'),
    }),
    details: ({ device: { battery }, t }) => {
      if (!battery) return [];
      const status = battery.charging
        ? battery.level === 1
          ? 'charged'
          : 'charging'
        : 'discharging';
      const rows: [string, string][] = [[t('menuBar.power'), t(`menuBar.${status}`)]];
      const seconds = battery.charging ? battery.chargingTime : battery.dischargingTime;
      if (seconds) {
        const total = Math.ceil(seconds / 60);
        const hours = Math.floor(total / 60);
        rows.push([
          t(battery.charging ? 'menuBar.timeToFull' : 'menuBar.timeLeft'),
          t(hours ? 'menuBar.hoursMinutes' : 'menuBar.minutes', { hours, minutes: total % 60 }),
        ]);
      }
      return rows;
    },
  },
  {
    id: 'appearance',
    title: 'menuBar.appearance',
    category: 'appearance',
    icon: 'adjustments',
    kind: 'selector',
    supportsMenuBar: true,
    sizes: ['1x1', '2x1', '4x1', '4x2'],
    defaultSize: '4x2',
    keywords: ['主题', '浅色', '深色', '自动', 'light', 'dark', 'auto'],
    state: ({ preferences, t }) => {
      const { icon, label } =
        appearanceOptions.find(({ id }) => id === preferences.appearance) ?? appearanceOptions[2];
      return { icon, subtitle: t(label) };
    },
  },
  toggle(
    'stage-manager',
    'menuBar.stage',
    'desktop',
    'layout-sidebar',
    ({ preferences }) => preferences.stageManager,
    ({ preferences }) => preferences.setStageManager(!preferences.stageManager),
    { supportsMenuBar: true },
  ),
  toggle(
    'dock-auto-hide',
    'controlCenter.dockAutoHide',
    'desktop',
    'layout-grid',
    ({ preferences }) => preferences.dock.dockAutoHide,
    ({ preferences }) => preferences.setDock('dockAutoHide', !preferences.dock.dockAutoHide),
  ),
  toggle(
    'stage-auto-hide',
    'controlCenter.stageAutoHide',
    'desktop',
    'layout-sidebar',
    ({ preferences }) => preferences.stageAutoHide,
    ({ preferences }) => preferences.setStageAutoHide(!preferences.stageAutoHide),
    { available: ({ preferences }) => preferences.stageManager },
  ),
  slider('dockSize', DOCK_SIZE),
  slider('dockMagnification', DOCK_MAGNIFICATION),
  {
    id: 'fullscreen',
    title: 'menuBar.fullscreen',
    category: 'desktop',
    kind: 'toggle',
    icon: 'fullscreen',
    sizes: compactSizes,
    defaultSize: '1x1',
    supportsMenuBar: true,
    available: ({ device }) => device.fullscreenSupported,
    state: ({ device, t }) => ({
      active: device.fullscreen,
      icon: device.fullscreen ? 'fullscreen-exit' : 'fullscreen',
      subtitle: onOff(t, device.fullscreen),
    }),
    run: ({ device }) => device.toggleFullscreen(),
  },
  toggle(
    'dynamic-wallpaper',
    'menuBar.wallpaper',
    'wallpaper',
    'image',
    ({ wallpaperPaused }) => !wallpaperPaused,
    ({ toggleWallpaper }) => toggleWallpaper(),
    {
      supportsMenuBar: true,
      available: ({ dynamicWallpaper }) => dynamicWallpaper,
      state: ({ wallpaperPaused, t }) => ({
        active: !wallpaperPaused,
        subtitle: t(wallpaperPaused ? 'menuBar.paused' : 'menuBar.playing'),
      }),
    },
  ),
  {
    id: 'next-wallpaper',
    title: 'controlCenter.nextWallpaper',
    category: 'wallpaper',
    icon: 'refresh',
    kind: 'action',
    sizes: compactSizes,
    defaultSize: '1x1',
    state: ({ wallpaperLoading }) => ({ pending: wallpaperLoading }),
    run: ({ nextWallpaper }) => nextWallpaper(),
  },
  app('app-wallpaper', 'wallpaper'),
  app('app-calculator', 'utilities'),
  app('app-clock', 'utilities'),
  app('app-calendar', 'utilities'),
  app('app-notes', 'utilities'),
  { ...app('app-settings', 'system'), title: 'menuBar.settings' },
  {
    id: 'lock-screen',
    title: 'controlCenter.lock',
    category: 'system',
    icon: 'lock',
    kind: 'action',
    sizes: compactSizes,
    defaultSize: '2x1',
    supportsMenuBar: true,
    run: ({ lock }) => lock(),
  },
  toggle(
    'wake-lock',
    'menuBar.wakeLock',
    'system',
    'screen-wake-lock',
    ({ device }) => device.wakeLockActive,
    ({ device }) => device.toggleWakeLock(),
    {
      supportsMenuBar: true,
      available: ({ device }) => device.wakeLockSupported,
      state: ({ device, t }) => ({
        active: device.wakeLockActive,
        pending: device.wakeLockPending,
        subtitle: onOff(t, device.wakeLockActive),
      }),
    },
  ),
  {
    id: 'radio-playback',
    title: 'controlCenter.radio',
    category: 'apps',
    icon: 'radio',
    appIcon: 'radio',
    kind: 'media',
    mediaSource: 'radio',
    sizes: ['2x2', '4x1', '4x2'],
    defaultSize: '4x2',
    keywords: ['radio', '电台', '广播', '直播'],
  },
  app('app-radio', 'apps'),
  {
    id: 'music-playback',
    title: 'controlCenter.music',
    category: 'apps',
    icon: 'music',
    appIcon: 'music',
    kind: 'media',
    mediaSource: 'music',
    sizes: ['2x2', '4x1', '4x2'],
    defaultSize: '4x2',
    keywords: ['music', '音乐', '歌曲', '播放'],
  },
  app('app-music', 'apps'),
  app('app-weather', 'apps'),
  app('app-explore', 'apps'),
  app('app-apps', 'apps'),
  app('app-widgets', 'apps'),
];

const definitions = new Map(controlDefinitions.map((definition) => [definition.id, definition]));
export const getControlDefinition = (id: string) => definitions.get(id);
