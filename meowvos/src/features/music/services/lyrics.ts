/**
 * LRC 解析：支持多时间戳、offset、翻译行合并与纯文本降级。
 * 只产出纯文本行，渲染层禁止 v-html。
 */
import type { LyricsLine, MusicLyrics } from '../types';

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_TAG = /\[offset:\s*([+-]?\d+)\s*\]/i;

function fractionMs(value: string | undefined): number {
  if (!value) return 0;
  if (value.length === 1) return Number(value) * 100;
  if (value.length === 2) return Number(value) * 10;
  return Number(value.slice(0, 3));
}

export function parseLyrics(
  trackId: string,
  providerId: string | null,
  lrc: string | null,
): MusicLyrics {
  if (!lrc || !lrc.trim()) return { trackId, providerId, lines: [], synced: false };

  const offsetMatch = OFFSET_TAG.exec(lrc);
  const offset = offsetMatch ? Number(offsetMatch[1]) || 0 : 0;
  const timed = new Map<number, string[]>();
  const plain: string[] = [];
  let hasTime = false;

  for (const raw of lrc.split(/\r?\n/)) {
    const times: number[] = [];
    for (const match of raw.matchAll(TIME_TAG)) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) continue;
      times.push(Math.max(0, minutes * 60_000 + seconds * 1_000 + fractionMs(match[3]) + offset));
    }
    const text = raw.replace(TIME_TAG, '').trim();
    if (!times.length) {
      if (text) plain.push(text);
      continue;
    }
    hasTime = true;
    if (!text) continue;
    for (const time of times) {
      const bucket = timed.get(time);
      if (bucket) bucket.push(text);
      else timed.set(time, [text]);
    }
  }

  if (!hasTime) {
    return {
      trackId,
      providerId,
      synced: false,
      lines: plain.map((text) => ({ time: null, text })),
    };
  }

  const lines: LyricsLine[] = [...timed.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([time, texts]) => ({ time, text: texts.join('\n') }));
  return { trackId, providerId, synced: true, lines };
}

/** 二分定位当前行；无时间轴歌词返回 -1。 */
export function activeLineIndex(lines: readonly LyricsLine[], positionMs: number): number {
  if (!lines.length) return -1;
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const time = lines[middle]!.time;
    if (time === null) return -1;
    if (time <= positionMs) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}
