import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindMediaSession, syncMediaPosition } from './mediaSession';
const item = { source: 'music' as const, id: 'm', title: 'Music', live: false };
describe('browser media session', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('clears point-in-time progress for live and empty sources', () => {
    const setPositionState = vi.fn();
    vi.stubGlobal('navigator', { mediaSession: { setPositionState } });
    syncMediaPosition(item, true, 1000, 20000);
    expect(setPositionState).toHaveBeenLastCalledWith({
      duration: 20,
      position: 1,
      playbackRate: 1,
    });
    syncMediaPosition({ ...item, source: 'radio', live: true }, false, 1000, 20000);
    expect(setPositionState).toHaveBeenLastCalledWith();
    syncMediaPosition(null, false, 0, null);
    expect(setPositionState).toHaveBeenLastCalledWith();
  });
  it('replaces action handlers rather than accumulating listeners', () => {
    const handlers = new Map<string, () => void>();
    vi.stubGlobal('navigator', {
      mediaSession: {
        setActionHandler: (name: string, handler: () => void) => handlers.set(name, handler),
      },
    });
    const first = {
      play: vi.fn(),
      pause: vi.fn(),
      previous: vi.fn(),
      next: vi.fn(),
      seek: vi.fn(),
    };
    const second = { ...first, play: vi.fn() };
    bindMediaSession(first);
    bindMediaSession(second);
    handlers.get('play')?.();
    expect(first.play).not.toHaveBeenCalled();
    expect(second.play).toHaveBeenCalledOnce();
    expect(handlers.size).toBe(5);
  });
});
