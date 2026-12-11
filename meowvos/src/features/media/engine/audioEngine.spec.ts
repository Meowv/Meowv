import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine, type AudioEngineEvents } from './audioEngine';
class FakeAudio extends EventTarget {
  src = '';
  preload = '';
  volume = 1;
  muted = false;
  paused = true;
  currentTime = 0;
  duration = 20;
  load() {}
  pause() {
    this.paused = true;
  }
  async play() {
    this.paused = false;
  }
  removeAttribute() {
    this.src = '';
  }
}
const handlers = (): AudioEngineEvents => ({
  onPlaying: vi.fn(),
  onPaused: vi.fn(),
  onBuffering: vi.fn(),
  onEnded: vi.fn(),
  onTime: vi.fn(),
  onError: vi.fn(),
  onVolume: vi.fn(),
});
describe('audio source lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('applies volume before first playback and detaches the replaced element', () => {
    vi.stubGlobal('Audio', FakeAudio);
    const events = handlers();
    const engine = createAudioEngine(events);
    engine.setVolume(0.2);
    engine.setMuted(true);
    engine.load('https://media.test/a', 1);
    const old = engine.element!;
    expect(old.volume).toBe(0.2);
    expect(old.muted).toBe(true);
    engine.load('https://media.test/b', 2);
    old.dispatchEvent(new Event('error'));
    old.dispatchEvent(new Event('timeupdate'));
    expect(events.onError).not.toHaveBeenCalled();
    expect(events.onTime).not.toHaveBeenCalled();
    expect(old.src).toBe('');
    engine.element!.dispatchEvent(new Event('timeupdate'));
    expect(events.onTime).toHaveBeenCalledWith(0, 20000, 2);
    engine.dispose();
    engine.element?.dispatchEvent(new Event('error'));
    expect(events.onError).not.toHaveBeenCalled();
  });
});
