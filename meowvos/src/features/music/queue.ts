/**
 * 播放队列：顺序、列表循环、单曲循环与随机。
 * 队列是纯数据，不持有音频元素；媒体底座只通过 adapter 取上一首/下一首。
 */
import type { MusicTrack } from './types';

export type RepeatMode = 'off' | 'all' | 'one';

export class MusicQueue {
  tracks: MusicTrack[] = [];
  index = -1;
  repeat: RepeatMode = 'off';
  shuffle = false;
  private shuffleHistory: number[] = [];

  get current(): MusicTrack | null {
    return this.tracks[this.index] ?? null;
  }

  get hasNext(): boolean {
    if (!this.tracks.length) return false;
    if (this.shuffle) return this.tracks.length > 1 || this.repeat === 'all';
    return this.index + 1 < this.tracks.length || this.repeat === 'all';
  }

  get hasPrevious(): boolean {
    if (!this.tracks.length) return false;
    return this.index > 0 || this.shuffleHistory.length > 0 || this.repeat === 'all';
  }

  load(tracks: readonly MusicTrack[], startId?: string): void {
    this.tracks = [];
    this.append(tracks);
    const start = startId ? this.tracks.findIndex((track) => track.id === startId) : 0;
    this.index = this.tracks.length ? Math.max(0, start) : -1;
    this.shuffleHistory = [];
  }

  append(tracks: readonly MusicTrack[]): void {
    const known = new Set(this.tracks.map((track) => track.id));
    for (const track of tracks) {
      if (known.has(track.id)) continue;
      known.add(track.id);
      this.tracks.push(track);
    }
  }

  playAt(index: number): MusicTrack | null {
    if (index < 0 || index >= this.tracks.length) return null;
    this.index = index;
    return this.current;
  }

  playById(id: string): MusicTrack | null {
    const index = this.tracks.findIndex((track) => track.id === id);
    return index >= 0 ? this.playAt(index) : null;
  }

  /** 读取候选不推进游标，异步意图验证后才 select。 */
  peekNext(reason: 'manual' | 'ended'): MusicTrack | null {
    return this.copy().next(reason);
  }

  peekPrevious(): MusicTrack | null {
    return this.copy().previous();
  }

  private copy(): MusicQueue {
    const copy = new MusicQueue();
    copy.tracks = this.tracks;
    copy.index = this.index;
    copy.repeat = this.repeat;
    copy.shuffle = this.shuffle;
    copy.shuffleHistory = [...this.shuffleHistory];
    return copy;
  }

  select(id: string): void {
    const index = this.tracks.findIndex((track) => track.id === id);
    if (index < 0 || index === this.index) return;
    if (this.shuffle) {
      if (this.shuffleHistory.at(-1) === index) this.shuffleHistory.pop();
      else if (this.index >= 0) {
        this.shuffleHistory.push(this.index);
        if (this.shuffleHistory.length > 100) this.shuffleHistory.shift();
      }
    }
    this.index = index;
  }

  next(reason: 'manual' | 'ended', random: () => number = Math.random): MusicTrack | null {
    if (!this.tracks.length) return null;
    if (reason === 'ended' && this.repeat === 'one' && this.index >= 0) return this.current;

    if (this.shuffle) {
      if (this.tracks.length === 1) return this.repeat === 'all' ? this.current : null;
      let next = this.index;
      for (let attempt = 0; attempt < 8 && next === this.index; attempt++)
        next = Math.floor(random() * this.tracks.length);
      if (next === this.index) next = (this.index + 1) % this.tracks.length;
      this.shuffleHistory.push(this.index);
      this.index = next;
      return this.current;
    }

    const next = this.index + 1;
    if (next >= this.tracks.length) {
      if (this.repeat !== 'all') return null;
      this.index = 0;
      return this.current;
    }
    this.index = next;
    return this.current;
  }

  previous(): MusicTrack | null {
    if (!this.tracks.length) return null;
    if (this.shuffle) {
      const previous = this.shuffleHistory.pop();
      if (previous !== undefined) {
        this.index = previous;
        return this.current;
      }
    }
    if (this.index > 0) {
      this.index -= 1;
      return this.current;
    }
    if (this.repeat === 'all') {
      this.index = this.tracks.length - 1;
      return this.current;
    }
    return null;
  }

  removeAt(index: number): void {
    if (index < 0 || index >= this.tracks.length) return;
    this.tracks.splice(index, 1);
    this.shuffleHistory = this.shuffleHistory
      .filter((entry) => entry !== index)
      .map((entry) => (entry > index ? entry - 1 : entry));
    if (!this.tracks.length) {
      this.index = -1;
    } else if (index < this.index) {
      this.index -= 1;
    } else if (index === this.index) {
      this.index = Math.min(this.index, this.tracks.length - 1);
    }
  }

  clear(): void {
    this.tracks = [];
    this.index = -1;
    this.shuffleHistory = [];
  }
}
