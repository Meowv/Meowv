/**
 * 电台队列的纯逻辑：顺序/随机、成功历史、上一台与下一台。
 * 不依赖 Vue 或浏览器，便于单测。
 */
import type { RadioStation } from './services/directory';

export type RadioScope =
  { mode: 'auto' } | { mode: 'global' } | { mode: 'country'; countryCode: string };

export type RadioOrder = 'sequential' | 'shuffle';

export const HISTORY_LIMIT = 100;
export const SHUFFLE_RECENT = 10;

export function scopeKey(scope: RadioScope): string {
  return scope.mode === 'country' ? `country:${scope.countryCode}` : scope.mode;
}

export function resolveAutoScope(region: string | undefined): RadioScope {
  return region && /^[A-Z]{2}$/.test(region)
    ? { mode: 'country', countryCode: region }
    : { mode: 'global' };
}

export interface PlaybackHistory {
  played: string[];
  position: number;
}

export function emptyHistory(): PlaybackHistory {
  return { played: [], position: -1 };
}

export function currentUuid(history: PlaybackHistory): string | null {
  return history.played[history.position] ?? null;
}

/**
 * 记录一次成功播放。
 *
 * 已在历史中的条目只移动游标，保留前后记录，便于“下一台”继续前进；
 * 新条目会截断游标之后的记录再追加。
 */
export function recordPlayed(history: PlaybackHistory, uuid: string): PlaybackHistory {
  const existing = history.played.lastIndexOf(uuid);
  if (existing >= 0) return { played: history.played, position: existing };
  const played = [...history.played.slice(0, history.position + 1), uuid];
  const overflow = Math.max(0, played.length - HISTORY_LIMIT);
  return {
    played: overflow ? played.slice(overflow) : played,
    position: played.length - 1 - overflow,
  };
}

export function previousFromHistory(history: PlaybackHistory): string | null {
  return history.position > 0 ? history.played[history.position - 1] : null;
}

export function nextFromHistory(history: PlaybackHistory): string | null {
  return history.position < history.played.length - 1 ? history.played[history.position + 1] : null;
}

export function stationIndex(stations: readonly RadioStation[], uuid: string | null): number {
  if (!uuid) return -1;
  return stations.findIndex((station) => station.uuid === uuid);
}

/** 顺序模式下取列表中的下一台；到末尾停止，不无限循环。 */
export function sequentialNext(
  stations: readonly RadioStation[],
  uuid: string | null,
): RadioStation | null {
  const index = stationIndex(stations, uuid);
  if (index < 0) return stations[0] ?? null;
  return stations[index + 1] ?? null;
}

/** 随机模式排除当前台与最近 10 台，避免连续重复。 */
export function shuffleNext(
  stations: readonly RadioStation[],
  uuid: string | null,
  history: PlaybackHistory,
): RadioStation | null {
  const excluded = new Set<string>(history.played.slice(-SHUFFLE_RECENT));
  if (uuid) excluded.add(uuid);
  const candidates = stations.filter((station) => !excluded.has(station.uuid));
  const pool = candidates.length ? candidates : stations.filter((station) => station.uuid !== uuid);
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

export function pickNext(
  stations: readonly RadioStation[],
  uuid: string | null,
  order: RadioOrder,
  history: PlaybackHistory,
): RadioStation | null {
  return order === 'shuffle'
    ? shuffleNext(stations, uuid, history)
    : sequentialNext(stations, uuid);
}

export function findStation(
  stations: readonly RadioStation[],
  uuid: string | null,
): RadioStation | null {
  return uuid ? (stations.find((station) => station.uuid === uuid) ?? null) : null;
}
