import { expect, it } from 'vitest';
import { resizeTranslation } from './viewport';

const previous = { width: 1060, height: 559 };
const next = { width: 600, height: 250 };

it('moves only enough to bring the selected topic into the smaller viewport', () => {
  expect(
    resizeTranslation(previous, next, { left: 448, top: 248, width: 164, height: 62 }),
  ).toEqual({
    dx: -28,
    dy: -76,
  });
  expect(resizeTranslation(previous, next, { left: -17, top: 10, width: 164, height: 62 })).toEqual(
    {
      dx: 33,
      dy: 6,
    },
  );
});

it('does not move a topic that still fits', () => {
  expect(resizeTranslation(previous, next, { left: 120, top: 26, width: 160, height: 60 })).toEqual(
    {
      dx: 0,
      dy: 0,
    },
  );
});

it('centers an oversized topic on the constrained axis without decreasing scale', () => {
  expect(resizeTranslation(previous, next, { left: 80, top: 26, width: 640, height: 62 })).toEqual({
    dx: -100,
    dy: 0,
  });
});

it('preserves the original viewport center when nothing is selected', () => {
  expect(resizeTranslation(previous, next)).toEqual({ dx: -230, dy: -154.5 });
  expect(resizeTranslation(next, previous)).toEqual({ dx: 230, dy: 154.5 });
});

it('does not translate unmeasured axes when the canvas first becomes visible', () => {
  expect(resizeTranslation({ width: 0, height: 0 }, next)).toEqual({ dx: 0, dy: 0 });
});
