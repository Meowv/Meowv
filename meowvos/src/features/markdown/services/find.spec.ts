import { expect, it, vi } from 'vitest';
import { nextMatch, revealMatch } from './find';

it('keeps UTF-16 indices for literal searches and wraps without duplicating hits', () => {
  const value = 'İ🌿a+.你好a+.';
  expect(nextMatch(value, 'A+.', 0)).toEqual({ start: 3, end: 6, index: 1, total: 2 });
  expect(nextMatch(value, 'A+.', 6)).toEqual({ start: 8, end: 11, index: 2, total: 2 });
  expect(nextMatch(value, 'a+.', value.length)).toEqual(nextMatch(value, 'a+.', 0));
  expect(nextMatch(value, '', 0)).toBeUndefined();
  expect(nextMatch(value, 'missing', 0)).toBeUndefined();
});

it('measures wrapped lines at the fractional content width and scrolls only the matching editor', () => {
  const input = document.createElement('textarea');
  input.style.width = '420.5px';
  input.style.lineHeight = '20px';
  document.body.append(input);
  Object.defineProperties(input, {
    clientHeight: { value: 200 },
    clientWidth: { value: 406 },
    offsetWidth: { value: 421 },
  });
  const mirror = document.createElement('div');
  vi.spyOn(mirror, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 30, 811, 0));
  const range = document.createRange();
  range.getBoundingClientRect = vi.fn().mockReturnValue(new DOMRect(0, 830, 20, 40));
  const factory = vi.spyOn(document, 'createRange').mockReturnValue(range);
  try {
    input.value = '很长的段落'.repeat(100) + '目标';
    const hit = nextMatch(input.value, '目标', 0)!;
    input.setSelectionRange(hit.start, hit.end);
    revealMatch(input, mirror, hit);
    expect(mirror.style.width).toBe('405.5px');
    expect([range.startOffset, range.endOffset]).toEqual([hit.start, hit.end]);
    expect(input.scrollTop).toBe(230);
    input.scrollTop = 300;
    revealMatch(input, mirror, hit);
    expect(input.scrollTop).toBe(300);
    range.getBoundingClientRect = vi.fn().mockReturnValue(new DOMRect(0, 830, 20, 700));
    revealMatch(input, mirror, hit);
    expect(input.scrollTop).toBe(390);
    input.setSelectionRange(0, 0);
    input.scrollTop = 0;
    revealMatch(input, mirror, hit);
    expect(input.scrollTop).toBe(0);
  } finally {
    input.remove();
    factory.mockRestore();
  }
});
