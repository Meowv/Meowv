import { describe, expect, it } from 'vitest';
import { faviconKey } from './faviconCache';

describe('favicon cache key', () => {
  it('normalises scheme and host casing', () => {
    expect(faviconKey('https://Example.COM/a')).toBe(faviconKey('https://example.com/a'));
  });

  it('keeps sizes separate', () => {
    expect(faviconKey('https://example.com', 64)).not.toBe(faviconKey('https://example.com', 128));
  });
});
