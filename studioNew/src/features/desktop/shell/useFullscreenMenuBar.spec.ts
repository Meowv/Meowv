import { nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFullscreenMenuBar } from './useFullscreenMenuBar';

function move(y: number) {
  window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientY: y }));
}

describe('useFullscreenMenuBar', () => {
  const fullscreen = ref(false);
  const panel = ref(false);
  const id = ref<string>();
  const menu = useFullscreenMenuBar(
    () => fullscreen.value,
    () => panel.value,
    () => id.value,
  );

  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: () => null,
    });
    fullscreen.value = false;
    panel.value = false;
    id.value = undefined;
    menu.start();
  });

  afterEach(() => {
    menu.stop();
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'elementFromPoint');
  });

  it('does not take over the menu bar outside true fullscreen', async () => {
    move(80);
    fullscreen.value = true;
    id.value = 'notes';
    await nextTick();
    expect(menu.revealed.value).toBe(false);
  });

  it('reveals only at the top edge and hides after the pointer leaves', () => {
    fullscreen.value = true;
    id.value = 'notes';
    move(2);
    expect(menu.revealed.value).toBe(true);

    move(80);
    expect(menu.revealed.value).toBe(true);
    vi.advanceTimersByTime(120);
    expect(menu.revealed.value).toBe(false);
  });

  it('cancels pending hide when the pointer returns to the edge', () => {
    fullscreen.value = true;
    id.value = 'notes';
    move(2);
    move(80);
    vi.advanceTimersByTime(100);
    move(2);
    vi.advanceTimersByTime(300);
    expect(menu.revealed.value).toBe(true);
  });

  it('keeps the bar visible while a panel is open', async () => {
    fullscreen.value = true;
    id.value = 'notes';
    move(2);
    panel.value = true;
    await nextTick();
    move(80);
    vi.advanceTimersByTime(500);
    expect(menu.revealed.value).toBe(true);

    panel.value = false;
    await nextTick();
    vi.advanceTimersByTime(120);
    expect(menu.revealed.value).toBe(false);
  });

  it('hides again when fullscreen exits', async () => {
    fullscreen.value = true;
    id.value = 'notes';
    move(2);
    expect(menu.revealed.value).toBe(true);

    fullscreen.value = false;
    await nextTick();
    expect(menu.revealed.value).toBe(false);
  });
});
