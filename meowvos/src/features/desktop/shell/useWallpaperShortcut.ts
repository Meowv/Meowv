/** A single click stream recognizes both shortcut modes without firing on click two in triple-click mode. */
export function useWallpaperShortcut() {
  let sequence:
    { count: number; mode: number; x: number; y: number; start: number; last: number } | undefined;
  let lastSwitch = -Infinity;

  return (event: MouseEvent, mode: 0 | 2 | 3): boolean => {
    if (
      !mode ||
      event.detail === 0 ||
      event.button !== 0 ||
      event.shiftKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      sequence = undefined;
      return false;
    }

    const now = event.timeStamp;
    if (now - lastSwitch < 800) return false;
    if (
      !sequence ||
      sequence.mode !== mode ||
      now - sequence.last > 300 ||
      now - sequence.start > (mode === 2 ? 350 : 650) ||
      Math.hypot(sequence.x - event.clientX, sequence.y - event.clientY) > 8
    ) {
      sequence = { count: 1, mode, x: event.clientX, y: event.clientY, start: now, last: now };
      return false;
    }

    sequence.count++;
    sequence.last = now;
    if (sequence.count < mode) return false;
    lastSwitch = now;
    sequence = undefined;
    return true;
  };
}
