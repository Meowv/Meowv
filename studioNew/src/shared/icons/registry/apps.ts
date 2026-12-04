const FALLBACKS = import.meta.glob<string>('../assets/apps/*.svg', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});
const MACOS = import.meta.glob<string>('../assets/macos.local/*.webp', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

export const APP_ICON_NAMES = [
  'settings',
  'explore',
  'weather',
  'calendar',
  'clock',
  'calculator',
  'notes',
  'countdown',
  'trending',
  'wallpapers',
  'folder',
  'web',
  'default',
] as const;

export type AppIconName = (typeof APP_ICON_NAMES)[number];

export function appIconSources(name: AppIconName) {
  const local = MACOS[`../assets/macos.local/${name}-256.webp`];
  const retina = MACOS[`../assets/macos.local/${name}-512.webp`];
  return {
    fallback: FALLBACKS[`../assets/apps/${name}.svg`]!,
    local,
    srcset: local && retina ? `${local} 1x, ${retina} 2x` : undefined,
  };
}
