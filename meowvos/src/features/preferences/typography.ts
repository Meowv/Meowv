export const UI_TEXT_SIZES = ['small', 'default', 'large'] as const;
export type UiTextSize = (typeof UI_TEXT_SIZES)[number];
export type UiFont = 'system' | 'inter' | 'harmony';

export function normalizeTextSize(value: unknown): UiTextSize {
  return value === 'small' || value === 'large' ? value : 'default';
}

export function normalizeFont(value: unknown): UiFont {
  return value === 'inter' || value === 'harmony' ? value : 'system';
}

export function applyTypography(size: UiTextSize, font: UiFont) {
  const root = document.documentElement;
  if (size === 'default') delete root.dataset.meowvOsTextSize;
  else root.dataset.meowvOsTextSize = size;
  if (font === 'system') delete root.dataset.meowvOsFont;
  else root.dataset.meowvOsFont = font;
}

// 仅在打开外观设置时检查两个候选字体。由 CSS 选择字重和缺字回退，不注册字体。
export async function availableFonts() {
  const presets = [
    {
      value: 'inter',
      label: 'Inter',
      source: 'local("Inter"), local("Inter Regular"), local("Inter-Regular")',
    },
    {
      value: 'harmony',
      label: 'HarmonyOS Sans',
      source:
        'local("HarmonyOS Sans SC"), local("HarmonyOS Sans SC Regular"), local("HarmonyOS Sans")',
    },
  ] as const;
  const results = await Promise.allSettled(
    presets.map(async (preset) => {
      await new FontFace('MeowvUIProbe', preset.source).load();
      return { value: preset.value, label: preset.label };
    }),
  );
  return results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
}
