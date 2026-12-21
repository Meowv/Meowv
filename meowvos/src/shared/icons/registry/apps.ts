const ART = import.meta.glob<string>('../assets/apps/*.webp', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

/** 通用应用图标，同时用作加载失败时的兜底。 */
const PLACEHOLDER = ART['../assets/apps/default-256.webp']!;

export const APP_ICON_NAMES = [
  'apps',
  'settings',
  'explore',
  'weather',
  'calendar',
  'clock',
  'calculator',
  'woodenFish',
  'notes',
  'countdown',
  'weibo',
  'wallpapers',
  'widgets',
  'folder',
  'radio',
  'music',
  'books',
  'poetry',
  'markdown',
  'preview',
  'camera',
  'mermaid',
  'mind',
  'whiteboard',
  'chat',
  'default',
] as const;

export type AppIconName = (typeof APP_ICON_NAMES)[number];

export function isAppIconName(name: string): name is AppIconName {
  return (APP_ICON_NAMES as readonly string[]).includes(name);
}

/**
 * 每个图标只有一份资源：`assets/apps/<name>-256.webp` 与 `-512.webp`，
 * 由 `scripts/build-app-icons.sh` 统一产出。`fallback` 仅用于图片加载失败。
 */
export function appIconSources(name: AppIconName) {
  const local = ART[`../assets/apps/${name}-256.webp`];
  const retina = ART[`../assets/apps/${name}-512.webp`];
  return {
    src: local ?? PLACEHOLDER,
    srcset: local && retina ? `${local} 1x, ${retina} 2x` : undefined,
    fallback: PLACEHOLDER,
  };
}
