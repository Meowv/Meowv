import type { Translate } from '@/i18n';
import type { MediaSource } from '@/domain/media';
export function mediaTime(ms: number | null | undefined, placeholder = ''): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return placeholder;
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
export function mediaErrorMessage(source: MediaSource, code: string, t: Translate): string {
  if (code === 'no_media') return t(source === 'music' ? 'music.playbackEmpty' : 'radio.empty');
  const key = `${source}.error.${code}`;
  const text = t(key);
  return text === key ? t('media.sourceUnavailable') : text;
}
