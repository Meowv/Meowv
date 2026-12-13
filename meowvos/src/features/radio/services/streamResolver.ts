/**
 * 直播地址解析：点击计数 → url_resolved → url → UUID 详情兜底。
 * 点击计数失败不阻塞已知流起播；不解析播放列表文件。
 */
import type { MediaResolvedSource } from '@/domain/media';
import { fetchClickUrl, fetchStation, safeStreamUrl, type RadioStation } from './directory';

const CLICK_TIMEOUT_MS = 1_500;

export class RadioStreamError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'RadioStreamError';
  }
}

function mimeFor(station: RadioStation): string | null {
  const codec = (station.codec ?? '').toLowerCase();
  if (codec.includes('hls') || station.isHls) return 'application/vnd.apple.mpegurl';
  if (codec.includes('mp3') || codec.includes('mpeg')) return 'audio/mpeg';
  if (codec.includes('aac')) return 'audio/aac';
  if (codec.includes('ogg') || codec.includes('opus')) return 'audio/ogg';
  if (codec.includes('flac')) return 'audio/flac';
  return null;
}

function isPlaylist(url: string): boolean {
  return /\.(m3u|pls|asx|xspf)(\?|$)/i.test(url);
}

function nativeHlsSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const audio = document.createElement('audio');
  return !!audio.canPlayType('application/vnd.apple.mpegurl');
}

function timeout(signal: AbortSignal, ms: number): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(), ms);
  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    },
  };
}

async function clickUrl(station: RadioStation, signal: AbortSignal): Promise<string | undefined> {
  const limited = timeout(signal, CLICK_TIMEOUT_MS);
  try {
    return await fetchClickUrl(station.uuid, limited.signal);
  } finally {
    limited.dispose();
  }
}

type Candidate = { source: MediaResolvedSource } | { reason: string } | null;

function evaluate(station: RadioStation, url: string | undefined): Candidate {
  const safe = safeStreamUrl(url);
  if (!safe) return null;
  if (isPlaylist(safe)) return { reason: 'playlist_unsupported' };
  if (station.isHls && !nativeHlsSupported()) return { reason: 'hls_unsupported' };
  return { source: { url: safe, mimeType: mimeFor(station), expiresAt: null, seekable: false } };
}

function firstPlayable(
  station: RadioStation,
  urls: Array<string | undefined>,
): MediaResolvedSource | null {
  let reason: string | undefined;
  for (const url of urls) {
    const candidate = evaluate(station, url);
    if (!candidate) continue;
    if ('source' in candidate) return candidate.source;
    reason ??= candidate.reason;
  }
  if (reason) throw new RadioStreamError(reason);
  return null;
}

/** 用目录已有信息排除确定不受支持的流，不连接电台。 */
export function canStartStation(station: RadioStation): boolean {
  if (station.cachedPlayable !== undefined) return station.cachedPlayable;
  return [station.resolvedStreamUrl, station.streamUrl].some((url) => {
    const candidate = evaluate(station, url);
    return candidate && 'source' in candidate;
  });
}

export async function resolveStream(
  station: RadioStation,
  signal: AbortSignal,
): Promise<MediaResolvedSource> {
  const clicked = await clickUrl(station, signal).catch(() => undefined);
  signal.throwIfAborted();
  const direct = firstPlayable(station, [clicked, station.resolvedStreamUrl, station.streamUrl]);
  if (direct) return direct;

  const detail = await fetchStation(station.uuid, signal);
  if (detail) {
    const fallback = firstPlayable(detail, [detail.resolvedStreamUrl, detail.streamUrl]);
    if (fallback) return fallback;
  }
  throw new RadioStreamError('source_unavailable');
}
