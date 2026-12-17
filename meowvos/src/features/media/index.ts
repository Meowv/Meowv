/**
 * 公共媒体底座的唯一公开入口。
 * 电台与音乐只从这里导入，不互相引用内部文件。
 */
export { useMediaStore, setMediaEngineFactory } from './store';
export type { MediaEngineFactory } from './store';
export { default as MediaArtwork } from './components/MediaArtwork.vue';
export { default as MediaTransport } from './components/MediaTransport.vue';
export { default as MediaVolume } from './components/MediaVolume.vue';
export { default as MediaControlCard } from './components/MediaControlCard.vue';
export { MEDIA_PHASE_LABELS } from '@/domain/media';
export type {
  MediaAdapter,
  MediaItem,
  MediaPhase,
  MediaResolvedSource,
  MediaSnapshot,
  MediaSource,
} from '@/domain/media';

export { useMediaSource } from './useMediaSource';

export { mediaErrorMessage } from './format';
export { default as MediaAppLayout } from './components/MediaAppLayout.vue';
export { default as MediaSidebarAction } from './components/MediaSidebarAction.vue';
export { mediaSidebarState, mediaSidebarViewCommand } from './sidebarState';
export type { MediaSidebarApp } from './sidebarState';
export { default as MediaProgress } from './components/MediaProgress.vue';
export { default as MediaContentState } from './components/MediaContentState.vue';
export { default as MediaWidgetContent } from './components/MediaWidgetContent.vue';
export { default as MediaArtworkBackground } from './components/MediaArtworkBackground.vue';
export { default as MediaWave } from './components/MediaWave.vue';
