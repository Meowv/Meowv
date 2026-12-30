import { mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { useItemDissolve } from './useItemDissolve';

let unmount: (() => void) | undefined;

function setup(reduced = false) {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  vi.stubGlobal('matchMedia', () => ({
    matches: reduced,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const draws: { alpha: number; size: number; fillStyle: string }[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return {
      canvas: this,
      globalAlpha: 1,
      fillStyle: '',
      scale() {},
      clearRect() {},
      fillRect(
        this: { globalAlpha: number; fillStyle: string },
        _x: number,
        _y: number,
        size: number,
      ) {
        draws.push({ alpha: this.globalAlpha, size, fillStyle: this.fillStyle });
      },
    } as unknown as CanvasRenderingContext2D;
  });

  let dissolve!: ReturnType<typeof useItemDissolve>;
  const wrapper = mount(
    defineComponent({
      setup() {
        const layer = ref<HTMLElement | null>(null);
        dissolve = useItemDissolve(layer);
        return () => h('div', { ref: layer });
      },
    }),
  );
  unmount = () => wrapper.unmount();
  const tile = document.createElement('span');
  vi.spyOn(tile, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 120, 60, 60));
  vi.spyOn(wrapper.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 600));
  return { dissolve, tile, draws, canvases: () => wrapper.findAll('canvas').length };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('cancels restored items individually and stops drawing once the other burst finishes', () => {
  const { dissolve, tile, canvases } = setup();
  dissolve.play('a', tile, '#2f9e9e');
  dissolve.play('b', tile, '#e6793f', 'tile');
  expect(canvases()).toBe(2);
  expect(vi.getTimerCount()).toBe(1);

  dissolve.removeRestored(new Map([['b', {}]]));
  expect(canvases()).toBe(1);
  vi.advanceTimersByTime(600);
  expect(canvases()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('reduces particle work during overlapping bursts without dropping the second effect', () => {
  const { dissolve, tile, draws } = setup();
  vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(8);
  dissolve.play('a', tile, '#000000', 'tile');
  dissolve.play('b', tile, '#ffffff', 'tile');
  vi.advanceTimersByTime(16);
  expect(draws.filter((draw) => draw.fillStyle === '#000000')).toHaveLength(72);
  expect(draws.filter((draw) => draw.fillStyle === '#ffffff')).toHaveLength(36);
});

it('skips drawing for reduced motion', () => {
  const { dissolve, tile, canvases } = setup(true);
  dissolve.play('a', tile, '#2f9e9e');
  expect(canvases()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('finishes icons before large tiles and keeps only three simultaneous bursts', () => {
  const { dissolve, tile, canvases } = setup();
  dissolve.play('old', tile, '#62b644');
  dissolve.play('icon', tile, '#62b644');
  dissolve.play('tile-1', tile, '#62b644', 'tile');
  dissolve.play('tile-2', tile, '#62b644', 'tile');
  expect(canvases()).toBe(3);
  expect(vi.getTimerCount()).toBe(1);

  vi.advanceTimersByTime(600);
  expect(canvases()).toBe(2);
  vi.advanceTimersByTime(120);
  expect(canvases()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('gradually fades and shrinks for the configured duration before removing the canvas', () => {
  const { dissolve, tile, draws, canvases } = setup();
  dissolve.play('custom', tile, '#62b644', 'icon', { durationMs: 900 });
  vi.advanceTimersByTime(16);
  const first = draws.at(-1)!;
  expect(first.alpha).toBe(1);

  vi.advanceTimersByTime(450);
  const middle = draws.at(-1)!;
  expect(middle.alpha).toBeGreaterThan(0);
  expect(middle.alpha).toBeLessThan(first.alpha);
  expect(middle.size).toBeLessThan(first.size);

  vi.advanceTimersByTime(410);
  const end = draws.at(-1)!;
  expect(end.alpha).toBeLessThan(middle.alpha);
  expect(end.size).toBeLessThan(middle.size);
  expect(canvases()).toBe(1);
  vi.advanceTimersByTime(70);
  expect(canvases()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('allows an asynchronous removal to use its original bounds and discards stale captures on resize', () => {
  const { dissolve, tile, canvases } = setup();
  const snapshot = dissolve.capture(tile, '#62b644');
  expect(canvases()).toBe(0);
  dissolve.playCaptured('removed', snapshot);
  expect(canvases()).toBe(1);

  window.dispatchEvent(new Event('resize'));
  dissolve.playCaptured('stale', snapshot);
  expect(canvases()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('falls back to the theme accent when no particle color is provided', () => {
  document.documentElement.style.setProperty('--accent', '#123456');
  const { dissolve, tile, draws } = setup();
  dissolve.play('accent', tile, '');
  vi.advanceTimersByTime(16);
  expect(draws[0]?.fillStyle).toBe('#123456');
  expect(draws.at(-1)?.fillStyle).toBe('#123456');
  document.documentElement.style.removeProperty('--accent');
});
