/** 音乐应用内部领域类型；API DTO 只在 repository 中出现。 */
export interface MusicTrack {
  id: string;
  rank?: number;
  title: string;
  artists: string[];
  album: string | null;
  durationMs: number | null;
  coverUrl: string | null;
  isrc: string | null;
  /** 后端 availability：candidate / unavailable / preview。 */
  availability: string;
}

/** 目录只给出候选状态；是否能起播仍由选中后服务端解析决定。 */
export function isTrackSelectable(track: MusicTrack): boolean {
  return (
    !!track.id &&
    !!track.title.trim() &&
    (track.availability === 'candidate' || track.availability === 'preview')
  );
}

export interface MusicPage {
  items: MusicTrack[];
  nextCursor: string | null;
  partial: boolean;
  warnings: string[];
}

export interface MusicChart {
  chart: string;
  period: string;
  items: MusicTrack[];
}

export interface LyricsLine {
  /** 毫秒；纯文本歌词为 null。 */
  time: number | null;
  text: string;
}

export interface MusicLyrics {
  trackId: string;
  providerId: string | null;
  lines: LyricsLine[];
  synced: boolean;
}

export interface MusicAccessState {
  granted: boolean;
  available: boolean;
}

export type MusicFeedKind = 'recommend' | 'radio' | 'chart' | 'search';

export type MusicSection = 'daily' | 'recommend' | 'radio' | 'chart' | 'queue';
