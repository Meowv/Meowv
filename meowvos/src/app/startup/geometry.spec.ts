import { expect, it } from 'vitest';
import { getRevealGeometry } from './geometry';

it.each([
  { width: 1920, height: 1080, x: 800, y: 450, feather: 86.4 },
  { width: 3440, height: 1440, x: 1720, y: 648, feather: 96 },
  { width: 360, height: 800, x: 180, y: 360, feather: 40 },
])(
  'covers every corner at $width × $height from the actual Logo center',
  ({ width, height, x, y, feather }) => {
    const viewport = new DOMRect(24, 16, width, height);
    const logo = new DOMRect(viewport.left + x - 40, viewport.top + y - 40, 80, 80);
    const result = getRevealGeometry(viewport, logo);
    expect(result.x).toBe(x);
    expect(result.y).toBe(y);
    expect(result.feather).toBeCloseTo(feather);
    const corners = [
      [0, 0],
      [width, 0],
      [0, height],
      [width, height],
    ];
    expect(result.radius).toBe(
      Math.max(...corners.map(([left, top]) => Math.hypot(left - x, top - y))),
    );
  },
);
