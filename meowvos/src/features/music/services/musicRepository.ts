/**
 * 音乐目录适配：把后端 DTO 收敛成应用内类型。
 * 所有播放地址都来自 `POST /music/tracks/resolve`，不自行拼资源 URL。
 */
import { meowvOSApi } from '@/core/api';
import type {
  MusicDailyItem,
  MusicDailyPage,
  MusicRecommendationPage,
  MusicTrackDto,
} from '@/core/api/types';
import type { MediaResolvedSource } from '@/domain/media';
import type { MusicAccessState, MusicChart, MusicPage, MusicTrack } from '../types';

export function toTrack(dto: MusicTrackDto): MusicTrack {
  return {
    id: dto.id,
    title: dto.title,
    artists: Array.isArray(dto.artists) ? dto.artists.filter(Boolean) : [],
    album: dto.album ?? null,
    durationMs: typeof dto.durationMs === 'number' ? dto.durationMs : null,
    coverUrl: dto.coverUrl ?? null,
    isrc: dto.isrc ?? null,
    availability: dto.availability ?? 'unavailable',
  };
}

function toPage(page: MusicRecommendationPage): MusicPage {
  return {
    items: (page.items ?? []).map(toTrack),
    nextCursor: page.nextCursor ?? null,
    partial: !!page.partial,
    warnings: page.warnings ?? [],
  };
}

function chartRank(item: MusicDailyItem): number {
  return item.ranks?.length
    ? Math.min(...item.ranks.map((rank) => rank.rank))
    : Number.MAX_SAFE_INTEGER;
}

export const musicRepository = {
  async recommendations(signal?: AbortSignal): Promise<MusicPage> {
    return toPage(await meowvOSApi.music.recommendations(signal));
  },

  async candidates(cursor: string | null, signal?: AbortSignal): Promise<MusicPage> {
    return toPage(await meowvOSApi.music.candidates(cursor, 30, signal));
  },

  async radio(signal?: AbortSignal): Promise<MusicPage> {
    return toPage(await meowvOSApi.music.radio(signal));
  },

  async search(query: string, cursor: string | null, signal?: AbortSignal): Promise<MusicPage> {
    const page = await meowvOSApi.music.search(query, cursor, 30, signal);
    return {
      items: (page.items ?? []).map(toTrack),
      nextCursor: page.nextCursor ?? null,
      partial: !!page.partial,
      warnings: page.warnings ?? [],
    };
  },

  async chart(signal?: AbortSignal): Promise<MusicChart> {
    const page: MusicDailyPage = await meowvOSApi.music.charts(signal);
    const seen = new Set<string>();
    const items = [...(page.items ?? [])]
      .sort((a, b) => chartRank(a) - chartRank(b))
      .flatMap((item) => {
        const track = toTrack(item.track);
        if (seen.has(track.id)) return [];
        seen.add(track.id);
        const rank = chartRank(item);
        return [{ ...track, ...(rank < Number.MAX_SAFE_INTEGER ? { rank } : {}) }];
      });
    return { chart: page.chart ?? '', period: page.period ?? '', items };
  },

  async lyrics(
    trackId: string,
    providerId: string | null,
    signal?: AbortSignal,
  ): Promise<{ lrc: string | null; providerId: string | null }> {
    const payload = await meowvOSApi.music.lyrics(trackId, providerId, signal);
    return { lrc: payload.lrc ?? null, providerId: payload.providerId ?? null };
  },

  async resolve(
    trackId: string,
    signal?: AbortSignal,
  ): Promise<MediaResolvedSource & { providerId: string }> {
    const resolved = await meowvOSApi.music.resolve({ trackId, quality: 'auto' }, signal);
    return {
      url: resolved.audio.url,
      mimeType: resolved.audio.mimeType,
      expiresAt: resolved.audio.expiresAt,
      seekable: resolved.audio.seekable,
      providerId: resolved.providerId,
    };
  },

  async access(signal?: AbortSignal): Promise<MusicAccessState> {
    const access = await meowvOSApi.music.access(signal);
    return { granted: !!access.membershipGranted, available: !!access.membershipAvailable };
  },
};
