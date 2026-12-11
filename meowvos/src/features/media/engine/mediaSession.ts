/**
 * 浏览器 Media Session 集成：只做能力检测与同步，不虚构直播进度。
 */
import type { MediaItem, MediaPhase } from '@/domain/media';

export interface MediaSessionHandlers {
  play(): void;
  pause(): void;
  previous(): void;
  next(): void;
  seek(positionMs: number): void;
}

function session(): MediaSession | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.mediaSession;
}

export function bindMediaSession(handlers: MediaSessionHandlers): void {
  const target = session();
  if (!target) return;
  const bind = (action: MediaSessionAction, run: MediaSessionActionHandler) => {
    try {
      target.setActionHandler(action, run);
    } catch {
      // 某些浏览器只支持部分动作，忽略不支持项。
    }
  };
  bind('play', () => handlers.play());
  bind('pause', () => handlers.pause());
  bind('previoustrack', () => handlers.previous());
  bind('nexttrack', () => handlers.next());
  bind('seekto', (details) => {
    if (typeof details.seekTime === 'number') handlers.seek(details.seekTime * 1000);
  });
}

const PLAYBACK_STATE: Partial<Record<MediaPhase, MediaSessionPlaybackState>> = {
  playing: 'playing',
  buffering: 'playing',
  paused: 'paused',
  retrying: 'playing',
  error: 'none',
  idle: 'none',
};

export function syncMediaSession(item: MediaItem | null, phase: MediaPhase): void {
  const target = session();
  if (!target) return;
  if (!item) {
    target.metadata = null;
    target.playbackState = 'none';
    return;
  }
  if (typeof MediaMetadata !== 'undefined') {
    try {
      target.metadata = new MediaMetadata({
        title: item.title,
        artist: item.subtitle ?? '',
        album: '',
        artwork: item.artwork ? [{ src: item.artwork }] : [],
      });
    } catch {
      target.metadata = null;
    }
  }
  target.playbackState = PLAYBACK_STATE[phase] ?? 'none';
}

export function syncMediaPosition(
  item: MediaItem | null,
  seekable: boolean,
  positionMs: number,
  durationMs: number | null,
): void {
  const target = session();
  if (!target?.setPositionState) return;
  if (
    !item ||
    item.live ||
    !seekable ||
    !durationMs ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0
  ) {
    try {
      target.setPositionState();
    } catch {
      /* 部分浏览器不支持清除位置。 */
    }
    return;
  }
  try {
    target.setPositionState({
      duration: durationMs / 1000,
      position:
        Math.max(0, Math.min(Number.isFinite(positionMs) ? positionMs : 0, durationMs)) / 1000,
      playbackRate: 1,
    });
  } catch {
    // 位置越界或时长变化时浏览器可能抛错，忽略即可。
  }
}
