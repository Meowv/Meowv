import { describe, expect, it } from 'vitest';
import type { RadioStation } from './services/directory';
import {
  HISTORY_LIMIT,
  emptyHistory,
  nextFromHistory,
  pickNext,
  previousFromHistory,
  recordPlayed,
  resolveAutoScope,
  sequentialNext,
  shuffleNext,
} from './queue';

const station = (uuid: string): RadioStation => ({
  uuid,
  name: uuid,
  countryCode: 'CN',
  streamUrl: `https://stream.test/${uuid}`,
  isHls: false,
});

const stations = ['a', 'b', 'c', 'd'].map(station);

describe('radio queue', () => {
  it('records successful plays and truncates forward history', () => {
    let history = emptyHistory();
    history = recordPlayed(history, 'a');
    history = recordPlayed(history, 'b');
    history = recordPlayed(history, 'c');
    expect(history).toEqual({ played: ['a', 'b', 'c'], position: 2 });
    expect(previousFromHistory(history)).toBe('b');
    expect(nextFromHistory(history)).toBeNull();

    history = recordPlayed(history, 'b');
    expect(history).toEqual({ played: ['a', 'b', 'c'], position: 1 });
    expect(nextFromHistory(history)).toBe('c');
    history = recordPlayed(history, 'd');
    expect(history).toEqual({ played: ['a', 'b', 'd'], position: 2 });
  });

  it('caps history without losing the current position', () => {
    let history = emptyHistory();
    for (let index = 0; index < HISTORY_LIMIT + 5; index++)
      history = recordPlayed(history, `s${index}`);
    expect(history.played).toHaveLength(HISTORY_LIMIT);
    expect(history.played[history.position]).toBe(`s${HISTORY_LIMIT + 4}`);
  });

  it('stops at the end in sequential mode', () => {
    expect(sequentialNext(stations, 'c')?.uuid).toBe('d');
    expect(sequentialNext(stations, 'd')).toBeNull();
  });

  it('shuffle skips the current station and recent history', () => {
    let history = emptyHistory();
    for (const uuid of ['a', 'b', 'c']) history = recordPlayed(history, uuid);
    for (let attempt = 0; attempt < 20; attempt++) {
      const next = shuffleNext(stations, 'c', history);
      expect(next).not.toBeNull();
      expect(['a', 'b', 'c']).not.toContain(next?.uuid);
    }
    expect(pickNext(stations, 'c', 'shuffle', history)?.uuid).toBe('d');
  });

  it('resolves automatic scope with a global fallback', () => {
    expect(resolveAutoScope('CN')).toEqual({ mode: 'country', countryCode: 'CN' });
    expect(resolveAutoScope(undefined)).toEqual({ mode: 'global' });
    expect(resolveAutoScope('cn')).toEqual({ mode: 'global' });
  });
});
