/**
 * 系统级媒体会话的共享契约。
 *
 * 电台与音乐都只通过 `features/media` 的公开接口使用这里定义的类型：
 * 应用侧负责目录、队列与解析，媒体底座只负责唯一音源、状态机和系统集成。
 */

export type MediaSource = 'radio' | 'music';

export type MediaPhase =
  'idle' | 'resolving' | 'buffering' | 'playing' | 'paused' | 'retrying' | 'error';

/** 交给媒体底座的条目元数据；不包含播放地址与账号信息。 */
export interface MediaItem {
  source: MediaSource;
  /** 应用内稳定标识，例如电台 UUID 或曲目 ID。 */
  id: string;
  title: string;
  subtitle?: string;
  artwork?: string;
  /** 直播流没有真实时长，也不提供进度。 */
  live: boolean;
  durationMs?: number | null;
}

/** 适配器解析出的短期播放资源。 */
export interface MediaResolvedSource {
  url: string;
  mimeType?: string | null;
  expiresAt?: string | null;
  seekable: boolean;
}

/**
 * 媒体适配器由各应用实现。队列策略留在应用内，底座只请求“上一项/下一项”。
 */
export interface MediaAdapter {
  /** 准备可播放条目的元数据；媒体地址由 resolve 单独解析。 */
  prepareStart?(
    signal: AbortSignal,
    remembered?: MediaItem,
  ): MediaItem | null | Promise<MediaItem | null>;
  onScopeChanged?(): void;
  capabilities?(item: MediaItem): { canPrevious: boolean; canNext: boolean };
  /** 候选通过意图检查后才提交队列游标。 */
  onSelected?(item: MediaItem): void;
  resolve(item: MediaItem, signal: AbortSignal): Promise<MediaResolvedSource>;
  previous?(item: MediaItem, signal: AbortSignal): Promise<MediaItem | null>;
  next?(item: MediaItem, signal: AbortSignal): Promise<MediaItem | null>;
  /** 真实起播后回调；用于写入播放历史。 */
  onPlaying?(item: MediaItem): void;
  /** 自然播完时的去向；返回同一项表示单曲循环，返回 null 表示停止。 */
  onEnded?(item: MediaItem, signal: AbortSignal): MediaItem | null | Promise<MediaItem | null>;
}

/** 只读状态快照，供小组件与控制中心渲染。 */
export interface MediaSnapshot {
  item: MediaItem | null;
  phase: MediaPhase;
  positionMs: number;
  durationMs: number | null;
  seekable: boolean;
  volume: number;
  muted: boolean;
  canPrevious: boolean;
  canNext: boolean;
  errorCode?: string;
}

export const MEDIA_PHASE_LABELS: Record<MediaPhase, string> = {
  idle: 'media.status.idle',
  resolving: 'media.status.resolving',
  buffering: 'media.status.buffering',
  playing: 'media.status.playing',
  paused: 'media.status.paused',
  retrying: 'media.status.retrying',
  error: 'media.status.error',
};
