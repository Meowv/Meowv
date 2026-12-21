import { expect, it } from 'vitest';
import { dockLightFrames } from './useDockMotion';
import { genieSection } from './genieMotion';
import { dockBounceFrames, dockExpansionAt, dockWeight, followMotion } from './motionPresets';

it('uses continuous Dock falloff and a refresh-rate independent response', () => {
  expect(dockWeight(0, 100)).toBe(1);
  expect(dockWeight(100, 100)).toBe(0);
  expect(dockWeight(25, 100)).toBeGreaterThan(dockWeight(26, 100));
  const at120 = followMotion(followMotion(0, 30, 8, 35), 30, 8, 35);
  expect(at120).toBeCloseTo(followMotion(0, 30, 16, 35));
});

it('interpolates the Dock anchor between expanded slots and clamps to its edges', () => {
  const centers = [-60, 0, 60];
  const extras = [20, 40, 0];
  expect(dockExpansionAt(centers, extras, 180, -60)).toBe(-20);
  expect(dockExpansionAt(centers, extras, 180, -30)).toBe(-5);
  expect(dockExpansionAt(centers, extras, 180, 0)).toBe(10);
  expect(dockExpansionAt(centers, extras, 180, 140)).toBe(30);
  expect(dockExpansionAt(centers, extras, 180, -140)).toBe(-30);
});

it('bounces vertically from the baseline and returns without a fade', () => {
  const frames = dockBounceFrames(20);
  expect(frames[0]?.transform).toBe('translate3d(0, 0px, 0)');
  expect(frames[15]?.transform).toBe('translate3d(0, -20px, 0)');
  expect(frames.at(-1)?.transform).toBe(frames[0]?.transform);
  expect(frames.every((frame) => frame.opacity === undefined)).toBe(true);
});

it('pulls in the near edge first and converges each section on the same Dock icon', () => {
  const source = { x: 400, y: 80, width: 600, height: 480 };
  const dock = { x: 180, y: 768, width: 48, height: 48 };
  expect(genieSection(source, dock, 0, 0.5)).toEqual({ x: 400, y: 320, width: 600 });
  expect(genieSection(source, dock, 0.25, 1).width).toBeLessThan(
    genieSection(source, dock, 0.25, 0).width,
  );
  expect(genieSection(source, dock, 1, 0.5)).toEqual({ x: 180, y: 792, width: 48 });
});

it('keeps the mesh ordered when the original window overlaps or extends below the Dock', () => {
  const source = { x: 100, y: 80, width: 1000, height: 800 };
  for (const targetY of [100, 820, 910]) {
    const target = { x: 1100, y: targetY, width: 48, height: 48 };
    for (let step = 0; step <= 20; step++) {
      let previous = -Infinity;
      for (let index = 0; index <= 64; index++) {
        const { y, width } = genieSection(source, target, step / 20, index / 64);
        expect(y).toBeGreaterThan(previous);
        expect(width).toBeGreaterThanOrEqual(target.width);
        previous = y;
      }
    }
  }
});

it('tracks the window scale continuously while fading the traffic lights near the Dock', () => {
  const scale = 0.05;
  for (const restoring of [false, true]) {
    const frames = dockLightFrames(scale, restoring);
    const first = restoring ? scale : 1;
    const last = restoring ? 1 : scale;
    for (const axis of ['--light-parent-x', '--light-parent-y']) {
      const sizes = frames.filter((frame) => frame[axis] !== undefined);
      expect(sizes.map((frame) => [frame.offset, frame[axis]])).toEqual([
        [0, first],
        [1, last],
      ]);
    }
    expect(frames.map((frame) => frame.opacity)).toEqual(restoring ? [0, 0, 1, 1] : [1, 1, 0, 0]);
  }
});
