import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { ApiError, meowvOSApi } from '@/core/api';
import { playback } from './playback';

const api = meowvOSApi.camera;
const id = '012345abcdef';
const offer = 'v=0\r\ns=synthetic\r\n';
const answer = { type: 'answer' as const, sdp: offer };

class Track extends EventTarget {
  readonly stop = vi.fn();
  readyState = 'live';
  muted = false;
  constructor(readonly kind: string) {
    super();
  }
}
class Media {
  private readonly tracks: Track[] = [];
  addTrack(track: Track) {
    this.tracks.push(track);
  }
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((track) => track.kind === 'audio');
  }
}
class Peer extends EventTarget {
  static current: Peer;
  static gathering: RTCIceGatheringState = 'complete';
  iceGatheringState = Peer.gathering;
  iceConnectionState = 'new';
  connectionState = 'new';
  localDescription = { type: 'offer', sdp: offer };
  readonly addTransceiver = vi.fn();
  readonly createOffer = vi.fn(async () => ({ type: 'offer', sdp: offer }));
  readonly setLocalDescription = vi.fn(async () => {});
  readonly setRemoteDescription = vi.fn(async () => {});
  readonly close = vi.fn();
  constructor(readonly options: RTCConfiguration) {
    super();
    Peer.current = this;
  }
  track(track: Track) {
    const event = Object.assign(new Event('track'), { track });
    this.dispatchEvent(event);
  }
  connection(next: string) {
    this.connectionState = next;
    this.dispatchEvent(new Event('connectionstatechange'));
  }
}

function mockRtcTicket() {
  return {
    answer,
    expiresAt: Date.now() + 3600000,
    initial: { status: 'preparing' as const, audioAvailable: false },
    heartbeat: vi.fn(async () => ({ status: 'ready' as const, audioAvailable: true })),
    release: vi.fn(async () => {}),
  };
}
function mockHlsTicket() {
  return {
    playlist:
      location.origin + '/api/v1/camera/playback-sessions/pt_' + 'a'.repeat(43) + '/master.m3u8',
    initial: { status: 'ready' as const, audioAvailable: false },
    status: vi.fn(async () => ({ status: 'ready' as const, audioAvailable: false })),
    release: vi.fn(async () => {}),
  };
}
function mockVideo() {
  const video = document.createElement('video');
  vi.spyOn(video, 'canPlayType').mockReturnValue('probably');
  vi.spyOn(video, 'play').mockResolvedValue();
  vi.spyOn(video, 'pause').mockImplementation(() => {});
  vi.spyOn(video, 'load').mockImplementation(() => {});
  let callback: VideoFrameRequestCallback | undefined;
  const cancel = vi.fn(() => {
    callback = undefined;
  });
  Object.defineProperties(video, {
    requestVideoFrameCallback: {
      value: vi.fn((call: VideoFrameRequestCallback) => {
        callback = call;
        return 1;
      }),
    },
    cancelVideoFrameCallback: { value: cancel },
  });
  return {
    video,
    cancel,
    emitFrame() {
      callback?.(performance.now(), {} as VideoFrameCallbackMetadata);
    },
  };
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  Peer.gathering = 'complete';
  vi.stubGlobal('RTCPeerConnection', Peer);
  vi.stubGlobal('MediaStream', Media);
  vi.spyOn(api, 'capabilities').mockResolvedValue({
    transport: 'auto',
    webRtcAvailable: true,
    iceServers: [{ urls: ['stun:example.invalid:3478'] }],
  });
  vi.spyOn(api, 'start').mockResolvedValue(mockHlsTicket());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('WebRTC playback controller', () => {
  it('waits for an actual video frame, enables audio only after a usable audio track, and closes once', async () => {
    const ticket = mockRtcTicket();
    const start = vi.spyOn(api, 'startWebRtc').mockResolvedValue(ticket);
    const move = vi.spyOn(api, 'move').mockResolvedValue();
    const { video, emitFrame, cancel } = mockVideo();
    const update = vi.fn(),
      transport = vi.fn();
    const playbackSession = playback(video, id, update, transport);
    await playbackSession.start();
    const peer = Peer.current;
    expect(peer.options.iceServers).toEqual([{ urls: ['stun:example.invalid:3478'] }]);
    expect(start).toHaveBeenCalledExactlyOnceWith({
      deviceFingerprint: id,
      type: 'offer',
      sdp: offer,
    });
    expect(peer.addTransceiver.mock.calls).toEqual([
      ['video', { direction: 'recvonly' }],
      ['audio', { direction: 'recvonly' }],
    ]);
    expect(peer.setRemoteDescription).toHaveBeenCalledExactlyOnceWith(answer);
    expect(transport).toHaveBeenCalledExactlyOnceWith('webrtc');
    peer.connection('connected');
    const videoTrack = new Track('video');
    peer.track(videoTrack);
    await playbackSession.move('up');
    expect(move).not.toHaveBeenCalled();
    expect(update.mock.calls.some(([state]) => state === 'playing')).toBe(false);
    emitFrame();
    expect(update).toHaveBeenLastCalledWith('playing', false);
    await playbackSession.move('up');
    expect(move).toHaveBeenCalledOnce();
    const audioTrack = new Track('audio');
    peer.track(audioTrack);
    expect(update).toHaveBeenLastCalledWith('playing', true);
    expect(video.srcObject).not.toBeNull();
    expect(video.muted).toBe(true);
    playbackSession.stop();
    playbackSession.stop();
    expect(peer.close).toHaveBeenCalledOnce();
    expect(ticket.release).toHaveBeenCalledOnce();
    expect(videoTrack.stop).toHaveBeenCalledOnce();
    expect(audioTrack.stop).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    expect(api.start).not.toHaveBeenCalled();
  });

  it('releases a late RTC answer without attaching it after closing the window', async () => {
    const response = deferred<ReturnType<typeof mockRtcTicket>>();
    vi.spyOn(api, 'startWebRtc').mockReturnValue(response.promise);
    const { video } = mockVideo();
    const update = vi.fn(),
      session = playback(video, id, update);
    const running = session.start();
    await flushPromises();
    expect(api.startWebRtc).toHaveBeenCalledOnce();
    session.stop();
    const ticket = mockRtcTicket();
    response.resolve(ticket);
    await running;
    expect(ticket.release).toHaveBeenCalledOnce();
    expect(ticket.heartbeat).not.toHaveBeenCalled();
    expect(Peer.current.setRemoteDescription).not.toHaveBeenCalled();
    expect(video.play).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
  });

  it('retains the old stream lease only until HLS acquires a new ticket; stale RTC failures are ignored', async () => {
    const rtc = mockRtcTicket();
    vi.spyOn(api, 'startWebRtc').mockResolvedValue(rtc);
    const pending = deferred<ReturnType<typeof mockHlsTicket>>();
    vi.mocked(api.start).mockReturnValue(pending.promise);
    const { video } = mockVideo();
    const update = vi.fn(),
      transport = vi.fn(),
      session = playback(video, id, update, transport);
    await session.start();
    const peer = Peer.current;
    peer.connection('failed');
    peer.connection('failed');
    expect(peer.close).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    expect(rtc.release).not.toHaveBeenCalled();
    expect(api.start).toHaveBeenCalledOnce();
    const hls = mockHlsTicket();
    pending.resolve(hls);
    await flushPromises();
    expect(rtc.release).toHaveBeenCalledOnce();
    expect(transport.mock.calls).toEqual([['webrtc'], ['hls']]);
    expect(video.src).toBe(hls.playlist);
    session.stop();
    expect(hls.release).toHaveBeenCalledOnce();
    expect(rtc.release).toHaveBeenCalledOnce();
  });

  it('bounds the retained lease and releases any HLS ticket created after stopping', async () => {
    vi.useFakeTimers();
    const rtc = mockRtcTicket();
    vi.spyOn(api, 'startWebRtc').mockResolvedValue(rtc);
    const pending = deferred<ReturnType<typeof mockHlsTicket>>();
    vi.mocked(api.start).mockReturnValue(pending.promise);
    const { video } = mockVideo();
    const session = playback(video, id, vi.fn());
    await session.start();
    Peer.current.connection('failed');
    expect(rtc.release).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5001);
    expect(rtc.release).toHaveBeenCalledOnce();
    session.stop();
    const hls = mockHlsTicket();
    pending.resolve(hls);
    await Promise.resolve();
    await Promise.resolve();
    expect(hls.release).toHaveBeenCalledOnce();
    expect(video.play).not.toHaveBeenCalled();
  });

  it('does not fallback on an authorization failure from the capability endpoint', async () => {
    vi.mocked(api.capabilities).mockRejectedValue(new ApiError('Forbidden', 403));
    const startRtc = vi.spyOn(api, 'startWebRtc');
    const { video } = mockVideo();
    const update = vi.fn(),
      session = playback(video, id, update);
    await session.start();
    expect(update).toHaveBeenLastCalledWith(
      'error',
      false,
      expect.objectContaining({ status: 403 }),
    );
    expect(startRtc).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
    session.stop();
  });

  it('supports an older server without the capabilities endpoint', async () => {
    vi.mocked(api.capabilities).mockRejectedValue(new ApiError('Not found', 404));
    const { video } = mockVideo();
    const session = playback(video, id, vi.fn());
    await session.start();
    expect(api.start).toHaveBeenCalledOnce();
    session.stop();
  });

  it('heartbeat is serial, revocation stops immediately without fallback', async () => {
    vi.useFakeTimers();
    const ticket = mockRtcTicket();
    ticket.heartbeat.mockResolvedValueOnce({ status: 'ready', audioAvailable: true });
    ticket.heartbeat.mockRejectedValueOnce(new ApiError('Forbidden', 403));
    vi.spyOn(api, 'startWebRtc').mockResolvedValue(ticket);
    const { video, emitFrame } = mockVideo();
    const update = vi.fn(),
      session = playback(video, id, update);
    await session.start();
    Peer.current.track(new Track('video'));
    // Keep rendering frames, including during the heartbeat interval.
    const rendering = setInterval(emitFrame, 500);
    emitFrame();
    expect(ticket.heartbeat).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(15001);
    clearInterval(rendering);
    expect(ticket.heartbeat).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith(
      'error',
      false,
      expect.objectContaining({ status: 403 }),
    );
    expect(ticket.release).toHaveBeenCalledOnce();
    expect(Peer.current.close).toHaveBeenCalledOnce();
    expect(api.start).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30000);
    expect(ticket.heartbeat).toHaveBeenCalledTimes(2);
    session.stop();
  });

  it('does not submit partial ICE offers and falls back after the gathering timeout', async () => {
    vi.useFakeTimers();
    Peer.gathering = 'gathering';
    const startRtc = vi.spyOn(api, 'startWebRtc');
    const { video } = mockVideo();
    const session = playback(video, id, vi.fn());
    const run = session.start();
    await vi.advanceTimersByTimeAsync(10001);
    await run;
    await Promise.resolve();
    expect(startRtc).not.toHaveBeenCalled();
    expect(Peer.current.close).toHaveBeenCalledOnce();
    expect(api.start).toHaveBeenCalledOnce();
    session.stop();
  });

  it('allows a bounded reconnect window and fails only after actual frames stall', async () => {
    vi.useFakeTimers();
    const rtc = mockRtcTicket();
    vi.spyOn(api, 'startWebRtc').mockResolvedValue(rtc);
    const { video, emitFrame } = mockVideo();
    const update = vi.fn(),
      session = playback(video, id, update);
    await session.start();
    Peer.current.track(new Track('video'));
    emitFrame();
    Peer.current.connection('disconnected');
    await vi.advanceTimersByTimeAsync(3000);
    Peer.current.connection('connected');
    emitFrame();
    expect(api.start).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(12001);
    expect(Peer.current.close).toHaveBeenCalledOnce();
    expect(api.start).toHaveBeenCalledOnce();
    session.stop();
  });
});

it.each([false, true])(
  'keeps legacy HLS polling unless the server enables fast mode (fast=%s)',
  async (fast) => {
    vi.useFakeTimers();
    vi.mocked(api.capabilities).mockResolvedValue({
      transport: 'hls',
      webRtcAvailable: false,
      fastHlsEnabled: fast,
      iceServers: [],
    });
    const ticket = {
      ...mockHlsTicket(),
      initial: { status: 'preparing' as const, audioAvailable: false },
    };
    vi.mocked(api.start).mockResolvedValue(ticket);
    const { video } = mockVideo();
    const session = playback(video, id, vi.fn());
    const run = session.start();
    const delay = fast ? 350 : 1000;
    await vi.advanceTimersByTimeAsync(delay - 1);
    expect(ticket.status).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await run;
    expect(ticket.status).toHaveBeenCalledOnce();
    expect(video.play).toHaveBeenCalledOnce();
    session.stop();
  },
);

it('opts into bounded HLS live edge only when the server enables fast mode', async () => {
  const options: Record<string, unknown>[] = [];
  vi.doMock('hls.js', () => ({
    default: class {
      static isSupported() {
        return true;
      }
      static Events = { ERROR: 'error' };
      constructor(value: Record<string, unknown>) {
        options.push(value);
      }
      destroy() {}
      attachMedia() {}
      loadSource() {}
      on() {}
    },
  }));
  try {
    for (const fast of [false, true]) {
      vi.mocked(api.capabilities).mockResolvedValue({
        transport: 'hls',
        webRtcAvailable: false,
        fastHlsEnabled: fast,
        iceServers: [],
      });
      const { video } = mockVideo();
      vi.mocked(video.canPlayType).mockReturnValue('');
      const session = playback(video, id, vi.fn());
      await session.start();
      session.stop();
    }
    expect(options).toHaveLength(2);
    expect(options[0]).not.toHaveProperty('liveSyncDurationCount');
    expect(options[1]).toMatchObject({
      liveSyncDurationCount: 3,
      liveMaxLatencyDurationCount: 5,
      maxLiveSyncPlaybackRate: 1.05,
    });
  } finally {
    vi.doUnmock('hls.js');
  }
});
