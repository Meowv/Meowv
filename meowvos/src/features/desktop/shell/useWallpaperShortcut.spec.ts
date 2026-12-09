import { expect, it } from 'vitest';
import { useWallpaperShortcut } from './useWallpaperShortcut';

it('does not switch early in triple-click mode or repeat during cooldown', () => {
  const shortcut = useWallpaperShortcut();
  function click(mode: 2 | 3, timeStamp: number, shiftKey = false) {
    return shortcut(
      { timeStamp, clientX: 40, clientY: 20, detail: 1, button: 0, shiftKey } as MouseEvent,
      mode,
    );
  }
  expect(click(3, 100)).toBe(false);
  expect(click(3, 225)).toBe(false);
  expect(click(3, 350)).toBe(true);
  expect(click(2, 400)).toBe(false);
  expect(click(2, 1200)).toBe(false);
  expect(click(2, 1250, true)).toBe(false);
  expect(click(2, 1300)).toBe(false);
  expect(click(2, 1400)).toBe(true);
});
