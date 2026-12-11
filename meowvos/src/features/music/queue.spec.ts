import { describe, expect, it } from 'vitest';
import { MusicQueue } from './queue';
import type { MusicTrack } from './types';

const track = (id: string): MusicTrack => ({
  id,
  title: id,
  artists: [],
  album: null,
  durationMs: null,
  coverUrl: null,
  isrc: null,
  availability: 'candidate',
});

const tracks = ['a', 'b', 'c'].map(track);

describe('music queue', () => {
  it('loads a list at the requested track', () => {
    const queue = new MusicQueue();
    queue.load(tracks, 'b');
    expect(queue.current?.id).toBe('b');
    expect(queue.hasNext).toBe(true);
  });

  it('stops at the end unless list repeat is on', () => {
    const queue = new MusicQueue();
    queue.load(tracks);
    expect(queue.next('manual')?.id).toBe('b');
    expect(queue.next('manual')?.id).toBe('c');
    expect(queue.next('manual')).toBeNull();

    queue.repeat = 'all';
    expect(queue.next('manual')?.id).toBe('a');
  });

  it('repeats a single track only when it ends naturally', () => {
    const queue = new MusicQueue();
    queue.load(tracks);
    queue.repeat = 'one';
    expect(queue.next('ended')?.id).toBe('a');
    expect(queue.next('manual')?.id).toBe('b');
  });

  it('shuffle never repeats the current track and supports going back', () => {
    const queue = new MusicQueue();
    queue.load(tracks);
    queue.shuffle = true;
    const first = queue.current?.id;
    const next = queue.next('manual', () => 0.99);
    expect(next).not.toBeNull();
    expect(next?.id).not.toBe(first);
    expect(queue.previous()?.id).toBe(first);
  });

  it('keeps the index stable when removing items', () => {
    const queue = new MusicQueue();
    queue.load(tracks, 'c');
    queue.removeAt(0);
    expect(queue.current?.id).toBe('c');
    queue.removeAt(1);
    expect(queue.tracks.map((entry) => entry.id)).toEqual(['b']);
    expect(queue.current?.id).toBe('b');
    queue.removeAt(0);
    expect(queue.current).toBeNull();
    expect(queue.index).toBe(-1);
  });

  it('appends without duplicating ids', () => {
    const queue = new MusicQueue();
    queue.load([track('a')]);
    queue.append([track('a'), track('b')]);
    expect(queue.tracks.map((entry) => entry.id)).toEqual(['a', 'b']);
  });
});

describe('music queue candidates', () => {
  it('does not move until a candidate is committed and deduplicates snapshots', () => {
    const queue = new MusicQueue();
    queue.load([...tracks, track('b')]);
    expect(queue.tracks).toHaveLength(3);
    expect(queue.peekNext('manual')?.id).toBe('b');
    expect(queue.current?.id).toBe('a');
    queue.select('b');
    expect(queue.peekPrevious()?.id).toBe('a');
    expect(queue.current?.id).toBe('b');
  });
  it('does not claim a manual next for one shuffled track without list repeat', () => {
    const queue = new MusicQueue();
    queue.load([track('a')]);
    queue.shuffle = true;
    expect(queue.hasNext).toBe(false);
    expect(queue.peekNext('ended')).toBeNull();
    queue.repeat = 'all';
    expect(queue.hasNext).toBe(true);
  });
  it('keeps shuffled history aligned after deleting an earlier item', () => {
    const queue = new MusicQueue();
    queue.load(tracks);
    queue.shuffle = true;
    queue.select('c');
    queue.select('b');
    queue.removeAt(0);
    expect(queue.current?.id).toBe('b');
    expect(queue.peekPrevious()?.id).toBe('c');
  });
});
