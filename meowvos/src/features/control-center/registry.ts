import { appearanceIcons } from '@/shared/icons/maps';
import type { ControlSize } from '@/domain/controlCenter';
import type { useDeviceStore } from '@/features/device';
import type { usePreferencesStore } from '@/features/preferences';
import type { Translate } from '@/i18n';
import type { AppIconName, SystemIconName, UiIconName } from '@/shared/icons/types';
import type { MediaSource } from '@/domain/media';

export const controlCategories = [
  'connection',
  'appearance',
  'desktop',
  'media',
  'system',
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
  { id: 'light', label: 'settings.appearance.light', icon: appearanceIcons.light },
  { id: 'dark', label: 'settings.appearance.dark', icon: appearanceIcons.dark },
  { id: 'system', label: 'settings.appearance.system', icon: appearanceIcons.system },
] as const;

type ActionResult = void | Promise<void | boolean>;

export interface ControlDefinition {
  id: string;
  title: string;
  category: Category;
  kind: 'toggle' | 'action' | 'status' | 'selector' | 'brightness' | 'volume' | 'media';
  icon: UiIconName;
  appIcon?: AppIconName;
  systemIcon?: SystemIconName;
  /** active 跟随全局会话；固定音源仅控制对应的 App。 */
  mediaSource?: MediaSource | 'active';
  sizes: readonly ControlSize[];
  defaultSize: ControlSize;
  supportsMenuBar?: boolean;
  keywords?: readonly string[];
  available?: (context: ControlContext) => boolean;
  state?: (context: ControlContext) => ControlState;
  details?: (context: ControlContext) => [string, string][];
  run?: (context: ControlContext) => ActionResult;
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
    title: 'controlCenter.appearance',
    category: 'appearance',
    icon: appearanceOptions[2].icon,
    kind: 'selector',
    run: ({ preferences }) => {
      const current = appearanceOptions.findIndex(({ id }) => id === preferences.appearance);
      const next = appearanceOptions[current + 1] ?? appearanceOptions[0];
      return preferences.setAppearance(next.id);
    },
    supportsMenuBar: true,
    sizes: ['1x1', '4x1'],
    defaultSize: '4x1',
    keywords: ['主题', '浅色', '深色', '自动', 'light', 'dark', 'auto'],
    state: ({ preferences, t }) => {
      const { icon, label } =
        appearanceOptions.find(({ id }) => id === preferences.appearance) ?? appearanceOptions[2];
      return { icon, subtitle: t(label) };
    },
  },
  {
    id: 'brightness',
    title: 'controlCenter.display',
    category: 'appearance',
    icon: 'sun',
    kind: 'brightness',
    sizes: ['4x1'],
    defaultSize: '4x1',
    keywords: ['亮度', '屏幕', '页面', 'brightness', 'display'],
  },
  toggle(
    'stage-manager',
    'menuBar.stage',
    'desktop',
    'layout-sidebar',
    ({ preferences }) => preferences.stageManager,
    ({ preferences }) => preferences.setStageManager(!preferences.stageManager),
    { supportsMenuBar: true, systemIcon: 'stage' },
  ),
  toggle(
    'dock-auto-hide',
    'controlCenter.dockAutoHide',
    'desktop',
    'layout-grid',
    ({ preferences }) => preferences.dock.dockAutoHide,
    ({ preferences }) => preferences.setDock('dockAutoHide', !preferences.dock.dockAutoHide),
    { systemIcon: 'dock' },
  ),
  {
    id: 'fullscreen',
    title: 'menuBar.fullscreen',
    category: 'desktop',
    kind: 'toggle',
    icon: 'fullscreen',
    sizes: ['1x1'],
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
    'appearance',
    'player-play-filled',
    ({ wallpaperPaused }) => !wallpaperPaused,
    ({ toggleWallpaper }) => toggleWallpaper(),
    {
      supportsMenuBar: true,
      appIcon: 'wallpapers',
      available: ({ dynamicWallpaper }) => dynamicWallpaper,
      state: ({ wallpaperPaused, t }) => ({
        icon: wallpaperPaused ? 'player-pause-filled' : 'player-play-filled',
        active: !wallpaperPaused,
        subtitle: t(wallpaperPaused ? 'menuBar.paused' : 'menuBar.playing'),
      }),
    },
  ),
  {
    id: 'next-wallpaper',
    title: 'controlCenter.nextWallpaper',
    category: 'appearance',
    icon: 'player-skip-forward-filled',
    appIcon: 'wallpapers',
    kind: 'action',
    sizes: ['1x1'],
    defaultSize: '1x1',
    state: ({ wallpaperLoading }) => ({ pending: wallpaperLoading }),
    run: ({ nextWallpaper }) => nextWallpaper(),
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
    id: 'lock-screen',
    title: 'controlCenter.lock',
    category: 'system',
    icon: 'lock',
    systemIcon: 'lock',
    kind: 'action',
    sizes: compactSizes,
    defaultSize: '2x1',
    supportsMenuBar: true,
    run: ({ lock }) => lock(),
  },
  {
    id: 'sound',
    title: 'controlCenter.sound',
    category: 'media',
    icon: 'volume',
    kind: 'volume',
    sizes: ['4x1'],
    defaultSize: '4x1',
    keywords: ['声音', '音量', '静音', 'volume', 'sound', 'audio'],
  },
  {
    id: 'now-playing',
    title: 'controlCenter.nowPlaying',
    category: 'media',
    icon: 'player-play-filled',
    kind: 'media',
    mediaSource: 'active',
    sizes: ['2x2'],
    defaultSize: '2x2',
    keywords: ['now playing', '当前播放', '音乐', '电台', '播放'],
  },
  {
    id: 'radio-playback',
    title: 'controlCenter.radio',
    category: 'media',
    icon: 'radio',
    appIcon: 'radio',
    kind: 'media',
    mediaSource: 'radio',
    sizes: ['2x2'],
    defaultSize: '2x2',
    keywords: ['radio', '电台', '广播', '直播'],
  },
  {
    id: 'music-playback',
    title: 'controlCenter.music',
    category: 'media',
    icon: 'music',
    appIcon: 'music',
    kind: 'media',
    mediaSource: 'music',
    sizes: ['2x2', '4x2'],
    defaultSize: '4x2',
    keywords: ['music', '音乐', '歌曲', '播放'],
  },
];

const definitions = new Map(controlDefinitions.map((definition) => [definition.id, definition]));
export const getControlDefinition = (id: string) => definitions.get(id);
