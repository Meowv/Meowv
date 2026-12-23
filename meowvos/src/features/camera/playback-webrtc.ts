import { ApiError, meowvOSApi } from '@/core/api';
import type { CameraDirection, CameraPlaybackCapabilities } from '@/core/api/types';
import type { Phase, PlaybackUpdate } from './playback';

const ICE_TIMEOUT = 10000;
const FIRST_FRAME_TIMEOUT = 45000;
const DISCONNECT_GRACE = 5000;
const STALLED_TIMEOUT = 12000;
const HEARTBEAT_INTERVAL = 15000;

// 只有传输能力或网络错误允许换协议；身份、授权、设备和配额错误必须终止。
export function mayUseHls(error: unknown, capability = false) {
  if (error instanceof ApiError) {
    if (error.code === 'xiaomi_session_expired') return false;
    return (
      error.status === 0 ||
      (capability && error.status === 404) ||
      (error.status === 503 &&
        ['webrtc_unavailable', 'rtc_unavailable', 'webrtc_negotiation_failed'].includes(
          error.code ?? '',
        ))
    );
  }
  return error instanceof Error && error.name !== 'StaleSessionError';
}

function gatherIce(peer: RTCPeerConnection, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  if (peer.iceGatheringState === 'complete') return Promise.resolve();
  // 非 trickle 信令：绝不提交未收集完成的 offer。
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => finish(new Error('ICE gathering timeout')), ICE_TIMEOUT);
    function finish(error?: Error) {
      clearTimeout(timer);
      peer.removeEventListener('icegatheringstatechange', check);
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    }
    function abort() {
      finish(new DOMException('Aborted', 'AbortError'));
    }
    function check() {
      if (peer.iceGatheringState === 'complete') finish();
    }
    peer.addEventListener('icegatheringstatechange', check);
    signal.addEventListener('abort', abort, { once: true });
    check();
  });
}

type Release = () => void;

export function webRtcAttempt(
  video: HTMLVideoElement,
  id: string,
  capabilities: CameraPlaybackCapabilities,
  update: PlaybackUpdate,
  failed: (error: unknown, release?: Release) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let peer: RTCPeerConnection | undefined;
  let media: MediaStream | undefined;
  let ticket: Awaited<ReturnType<typeof meowvOSApi.camera.startWebRtc>> | undefined;
  let firstTimer = 0,
    disconnectTimer = 0,
    heartbeatTimer = 0,
    monitor = 0,
    expiryTimer = 0,
    frameRequest = 0;
  let started = false,
    firstFrame = false,
    playRequested = false,
    availableAudio = false;
  let phase: Phase = 'preparing';
  let lastFrame = 0,
    lastMediaTime = -1,
    lastDecodedFrames = 0;
  let moving = false,
    lastMove = -Infinity;

  const audio = () =>
    availableAudio &&
    !!media?.getAudioTracks().some((track) => track.readyState === 'live' && !track.muted);
  function state(next: Phase) {
    if (signal.aborted) return;
    phase = next;
    if (!audio()) video.muted = true;
    update(next, audio());
  }
  function releaseTicket() {
    const owned = ticket;
    ticket = undefined;
    if (!owned) return undefined;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      void owned.release().catch(() => {});
    };
  }
  function close(hold = false) {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(firstTimer);
    clearTimeout(disconnectTimer);
    clearTimeout(heartbeatTimer);
    clearTimeout(expiryTimer);
    clearInterval(monitor);
    if (frameRequest && typeof video.cancelVideoFrameCallback === 'function')
      video.cancelVideoFrameCallback(frameRequest);
    peer?.close();
    peer = undefined;
    media?.getTracks().forEach((track) => track.stop());
    media = undefined;
    video.muted = true;
    video.pause();
    video.srcObject = null;
    video.removeAttribute('src');
    video.load();
    const release = releaseTicket();
    if (hold) return release;
    release?.();
  }
  function fail(error: unknown) {
    if (signal.aborted) return;
    const release = close(mayUseHls(error));
    failed(error, release);
  }
  function frame() {
    if (signal.aborted) return;
    lastFrame = performance.now();
    if (!firstFrame) {
      firstFrame = true;
      clearTimeout(firstTimer);
    }
    if (!disconnectTimer && phase !== 'playing') state('playing');
  }
  function pollFrame() {
    if (signal.aborted) return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
      // 不支持 requestVideoFrameCallback 的浏览器需观察实际解码数据与媒体时钟。
      const decoded = video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
      const progressed =
        decoded > 0 ? decoded > lastDecodedFrames : video.currentTime !== lastMediaTime;
      if (!firstFrame || progressed) {
        lastMediaTime = video.currentTime;
        lastDecodedFrames = decoded;
        frame();
      }
    }
  }
  function requestFrame() {
    if (signal.aborted) return;
    frameRequest = video.requestVideoFrameCallback(() => {
      if (signal.aborted) return;
      frame();
      requestFrame();
    });
  }
  function connectionState() {
    if (signal.aborted || !peer) return;
    const connection = peer.connectionState;
    const ice = peer.iceConnectionState;
    if (connection === 'failed' || ice === 'failed' || connection === 'closed') {
      fail(new Error('RTC connection failed'));
      return;
    }
    if (connection === 'disconnected' || ice === 'disconnected') {
      if (!disconnectTimer)
        disconnectTimer = window.setTimeout(
          () => fail(new Error('RTC connection interrupted')),
          DISCONNECT_GRACE,
        );
      if (firstFrame && phase === 'playing') state('buffering');
      return;
    }
    clearTimeout(disconnectTimer);
    disconnectTimer = 0;
    // connected 本身不表示已解码视频；只能由实际 frame() 更新 playing。
  }
  function receive(event: RTCTrackEvent) {
    if (signal.aborted || !media) {
      event.track.stop();
      return;
    }
    const track = event.track;
    media.addTrack(track);
    track.addEventListener(
      'ended',
      () => {
        if (signal.aborted) return;
        if (track.kind === 'video') fail(new Error('RTC video ended'));
        else state(phase);
      },
      { signal },
    );
    if (track.kind === 'audio') {
      for (const event of ['mute', 'unmute'])
        track.addEventListener(event, () => state(phase), { signal });
      state(phase);
      return;
    }
    if (track.kind !== 'video' || playRequested) return;
    playRequested = true;
    video.srcObject = media;
    if (typeof video.requestVideoFrameCallback === 'function') requestFrame();
    else
      for (const event of ['loadeddata', 'timeupdate', 'playing'])
        video.addEventListener(event, pollFrame, { signal });
    void video.play().catch(fail);
  }
  async function heartbeat() {
    if (signal.aborted || !ticket) return;
    try {
      const info = await ticket.heartbeat(signal);
      if (signal.aborted) return;
      if (info.status === 'failed' || info.status === 'stopped') {
        // 服务端已停止该观看会话；不得用另一个协议绕开其结果。
        fail(new ApiError('Playback stopped', 410));
        return;
      }
      if (availableAudio !== info.audioAvailable) {
        availableAudio = info.audioAvailable;
        state(phase);
      }
      heartbeatTimer = window.setTimeout(() => void heartbeat(), HEARTBEAT_INTERVAL);
    } catch (error) {
      fail(error);
    }
  }

  async function start() {
    if (started || signal.aborted) return;
    started = true;
    state('preparing');
    firstTimer = window.setTimeout(
      () => fail(new Error('RTC first frame timeout')),
      FIRST_FRAME_TIMEOUT,
    );
    try {
      peer = new RTCPeerConnection({
        iceServers: capabilities.iceServers.map(({ urls, username, credential }) => ({
          urls,
          ...(username != null ? { username } : {}),
          ...(credential != null ? { credential } : {}),
        })),
      });
      const currentPeer = peer;
      media = new MediaStream();
      video.muted = true;
      video.addEventListener('error', () => fail(new Error('RTC media error')), { signal });
      peer.addEventListener('track', receive, { signal });
      peer.addEventListener('connectionstatechange', connectionState, { signal });
      peer.addEventListener('iceconnectionstatechange', connectionState, { signal });
      peer.addTransceiver('video', { direction: 'recvonly' });
      peer.addTransceiver('audio', { direction: 'recvonly' });
      await peer.setLocalDescription(await peer.createOffer());
      if (signal.aborted) return;
      await gatherIce(currentPeer, signal);
      if (signal.aborted) return;
      const sdp = currentPeer.localDescription?.sdp;
      if (!sdp) throw new Error('Missing RTC offer');

      // 不主动中止正在签发票据的 POST；迟到的有效票据需要明确释放。
      // API 客户端自身仍有请求超时；服务器需在失联时主动回收。
      const result = await meowvOSApi.camera.startWebRtc({
        deviceFingerprint: id,
        type: 'offer',
        sdp,
      });
      if (signal.aborted) {
        void result.release().catch(() => {});
        return;
      }
      ticket = result;
      if (result.initial.status === 'failed' || result.initial.status === 'stopped')
        throw new ApiError('Playback stopped', 410);
      const remaining = result.expiresAt - Date.now();
      if (remaining <= 0) throw new ApiError('Playback expired', 410);
      expiryTimer = window.setTimeout(
        () => fail(new ApiError('Playback expired', 410)),
        Math.min(remaining, 0x7fffffff),
      );
      availableAudio = result.initial.audioAvailable;
      state('loading');
      await currentPeer.setRemoteDescription(result.answer);
      if (signal.aborted) return;
      monitor = window.setInterval(() => {
        if (typeof video.requestVideoFrameCallback !== 'function') pollFrame();
        if (!firstFrame) return;
        const elapsed = performance.now() - lastFrame;
        if (elapsed >= STALLED_TIMEOUT) fail(new Error('RTC video stalled'));
        else if (elapsed >= 2000 && phase === 'playing') state('buffering');
      }, 1000);
      void heartbeat();
    } catch (error) {
      fail(error);
    }
  }

  async function move(direction: CameraDirection) {
    if (signal.aborted || phase !== 'playing' || moving || performance.now() - lastMove < 650)
      return;
    moving = true;
    lastMove = performance.now();
    try {
      await meowvOSApi.camera.move(id, direction, signal);
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      moving = false;
    }
  }
  return { start, stop: () => close(), move };
}
