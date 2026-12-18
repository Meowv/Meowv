import { expect, it, vi } from 'vitest';
import { sceneUpdates } from './sceneUpdates';
it('coalesces drawing, avoids serialization while panning and flushes the last state before close', () => {
  vi.useFakeTimers();
  try {
    const updates = sceneUpdates();
    const save = vi.fn();
    for (let i = 0; i < 500; i++) updates.schedule(false, () => save(i));
    vi.advanceTimersByTime(1000);
    expect(save).not.toHaveBeenCalled();
    for (let i = 0; i < 100; i++) updates.schedule(true, () => save(i));
    updates.schedule(false, () => save(100));
    vi.advanceTimersByTime(150);
    expect(save).toHaveBeenCalledExactlyOnceWith(100);
    updates.schedule(true, () => save(101));
    updates.flush();
    updates.schedule(true, () => save(102));
    updates.cancel();
    vi.runAllTimers();
    expect(save).toHaveBeenLastCalledWith(101);
  } finally {
    vi.useRealTimers();
  }
});
