import type { MediaItem, MediaSource } from '@/domain/media';
import type { Translate } from '@/i18n';
import musicArtwork from './assets/sample-music.svg';
import radioArtwork from './assets/sample-radio.svg';

export function mediaPreview(source: MediaSource, t: Translate): MediaItem {
  return {
    source,
    id: 'preview',
    title: t(`media.sample.${source}`),
    subtitle: t(`media.sample.${source}Subtitle`),
    artwork: source === 'music' ? musicArtwork : radioArtwork,
    live: source === 'radio',
  };
}
