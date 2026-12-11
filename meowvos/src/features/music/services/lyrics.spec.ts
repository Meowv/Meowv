import { describe, expect, it } from 'vitest';
import { activeLineIndex, parseLyrics } from './lyrics';

describe('lrc parsing', () => {
  it('parses timestamps, offset and merged translations', () => {
    const lrc = [
      '[offset:500]',
      '[00:01.00]第一行',
      '[00:01.00]first line',
      '[00:03.50]第二行',
      '[00:03.50]second line',
      '[00:03.50][00:05.00]重复行',
    ].join('\n');
    const lyrics = parseLyrics('t1', 'qq', lrc);
    expect(lyrics.synced).toBe(true);
    expect(lyrics.lines[0]).toEqual({ time: 1500, text: '第一行\nfirst line' });
    expect(lyrics.lines[1]).toEqual({ time: 4000, text: '第二行\nsecond line\n重复行' });
    expect(lyrics.lines[2]).toEqual({ time: 5500, text: '重复行' });
  });

  it('falls back to plain text without timestamps', () => {
    const lyrics = parseLyrics('t1', null, '只是歌词\n第二行');
    expect(lyrics.synced).toBe(false);
    expect(lyrics.lines).toEqual([
      { time: null, text: '只是歌词' },
      { time: null, text: '第二行' },
    ]);
  });

  it('returns an empty result for missing lyrics', () => {
    expect(parseLyrics('t1', null, null).lines).toEqual([]);
    expect(parseLyrics('t1', null, '  ').lines).toEqual([]);
  });

  it('locates the active line by binary search', () => {
    const lines = [
      { time: 0, text: 'a' },
      { time: 1000, text: 'b' },
      { time: 3000, text: 'c' },
    ];
    expect(activeLineIndex(lines, -1)).toBe(-1);
    expect(activeLineIndex(lines, 0)).toBe(0);
    expect(activeLineIndex(lines, 2999)).toBe(1);
    expect(activeLineIndex(lines, 9000)).toBe(2);
    expect(activeLineIndex([{ time: null, text: 'x' }], 100)).toBe(-1);
  });
});
