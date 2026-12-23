import type { CameraDevice } from '@/core/api/types';
import type { playback, Phase } from './playback';

// 应用（包括画中画）优先，多个卡片之间只保留最后主动开始的一路。
let owner: { source: 'app' | 'widget'; stop: () => void } | undefined;

export function claimCameraPreview(source: 'app' | 'widget', stop: () => void) {
  if (source === 'widget' && owner?.source === 'app') return false;
  owner?.stop();
  owner = { source, stop };
  return true;
}

export function releaseCameraPreview(stop: () => void) {
  if (owner?.stop === stop) owner = undefined;
}

export interface CameraTransfer {
  restore: (session: CameraTransfer, phase: Phase) => boolean;
  video: HTMLVideoElement;
  stream: ReturnType<typeof playback>;
  devices: CameraDevice[];
  selected: CameraDevice;
  audio: boolean;
  userId: string;
  generation: number;
}

let sequence = 0;
let pending: (CameraTransfer & { key: string; phase: Phase; timer: number }) | undefined;

function detach() {
  const current = pending;
  if (!current) return;
  pending = undefined;
  clearTimeout(current.timer);
  document.removeEventListener('visibilitychange', cancelCameraTransfer);
  window.removeEventListener('pagehide', cancelCameraTransfer);
  releaseCameraPreview(cancelCameraTransfer);
  return current;
}
export function cancelCameraTransfer() {
  detach()?.stream.stop();
}

// 小组件中心可能先于应用挂载而卸载。仅在内存中暂存播放器，窗口只拿一次性标识。
export function transferCameraPreview(session: CameraTransfer) {
  cancelCameraTransfer();
  const key = 'camera-preview-' + ++sequence;
  pending = {
    ...session,
    key,
    phase: 'playing',
    timer: window.setTimeout(() => {
      const waiting = detach();
      if (waiting && !waiting.restore(waiting, waiting.phase)) waiting.stream.stop();
    }, 10000),
  };
  owner = { source: 'app', stop: cancelCameraTransfer };
  document.addEventListener('visibilitychange', cancelCameraTransfer);
  window.addEventListener('pagehide', cancelCameraTransfer);
  session.stream.setUpdate((phase, audio) => {
    if (pending?.key !== key) return;
    if (phase === 'error') return cancelCameraTransfer();
    pending.phase = phase;
    pending.audio = audio;
  });
  return key;
}
export function takeCameraPreview(key: string | undefined, userId: string, generation: number) {
  if (!pending || pending.key !== key) return;
  if (pending.userId !== userId || pending.generation !== generation || document.hidden) {
    cancelCameraTransfer();
    return;
  }
  return detach();
}
