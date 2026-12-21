import { afterEach, expect, it, vi } from 'vitest';
import { applyTypography, availableFonts, normalizeFont, normalizeTextSize } from './typography';

afterEach(() => {
  vi.unstubAllGlobals();
  applyTypography('default', 'system');
});

it('maps preferences to root attributes and clears both on fallback', () => {
  const root = document.documentElement;
  applyTypography('large', 'inter');
  expect(root.dataset.meowvOsTextSize).toBe('large');
  expect(root.dataset.meowvOsFont).toBe('inter');
  applyTypography('small', 'harmony');
  expect(root.dataset.meowvOsTextSize).toBe('small');
  expect(root.dataset.meowvOsFont).toBe('harmony');
  applyTypography(normalizeTextSize('other'), normalizeFont('unknown'));
  expect(root.hasAttribute('data-meowv-os-text-size')).toBe(false);
  expect(root.hasAttribute('data-meowv-os-font')).toBe(false);
});

it('only offers installed presets, including when local lookup is denied', async () => {
  const load = vi.fn().mockResolvedValueOnce({}).mockRejectedValue(new Error('unavailable'));
  vi.stubGlobal(
    'FontFace',
    class {
      load = load;
    },
  );
  expect(await availableFonts()).toEqual([{ value: 'inter', label: 'Inter' }]);
  expect(await availableFonts()).toEqual([]);
});
