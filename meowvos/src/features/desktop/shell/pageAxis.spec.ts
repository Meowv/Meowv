import { expect, it } from 'vitest';
import { axisDelta, canScrollY, normalizeWheelDelta, pageExtentOf } from './pageAxis';

it('measures the paging step on the active axis only', () => {
  expect(pageExtentOf({ width: 1000, height: 600 }, 'horizontal')).toBe(1000);
  expect(pageExtentOf({ width: 1000, height: 600 }, 'vertical')).toBe(600);
});

it('splits pointer movement into primary and cross axis components', () => {
  expect(axisDelta(30, -12, 'horizontal')).toEqual({ primary: 30, cross: -12 });
  expect(axisDelta(30, -12, 'vertical')).toEqual({ primary: -12, cross: 30 });
});

it('normalizes wheel delta modes to pixels', () => {
  expect(normalizeWheelDelta(3, 0, 600)).toBe(3);
  expect(normalizeWheelDelta(3, 1, 600)).toBe(48);
  expect(normalizeWheelDelta(2, 2, 600)).toBe(1200);
  // 视口尚未测量时不能把整页当成 0。
  expect(normalizeWheelDelta(2, 2, 0)).toBe(2);
});

it('reports whether a scroller still has room in the requested direction', () => {
  const middle = { scrollTop: 100, scrollHeight: 1200, clientHeight: 600 };
  expect(canScrollY(middle, 1)).toBe(true);
  expect(canScrollY(middle, -1)).toBe(true);

  const top = { scrollTop: 0, scrollHeight: 1200, clientHeight: 600 };
  expect(canScrollY(top, 1)).toBe(true);
  expect(canScrollY(top, -1)).toBe(false);

  const bottom = { scrollTop: 600, scrollHeight: 1200, clientHeight: 600 };
  expect(canScrollY(bottom, 1)).toBe(false);
  expect(canScrollY(bottom, -1)).toBe(true);

  const fitted = { scrollTop: 0, scrollHeight: 600, clientHeight: 600 };
  expect(canScrollY(fitted, 1)).toBe(false);
  expect(canScrollY(fitted, -1)).toBe(false);
});
