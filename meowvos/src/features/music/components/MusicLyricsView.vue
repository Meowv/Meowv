<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import {
  useMediaSource,
  MediaArtworkBackground,
  MediaArtwork,
  MediaContentState,
  mediaErrorMessage,
} from '@/features/media';
import type { Translate } from '@/i18n';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { activeLineIndex } from '../services/lyrics';
import type { MediaItem } from '@/domain/media';
import type { MusicLyrics } from '../types';

const props = defineProps<{
  lyrics: MusicLyrics | null;
  loading: boolean;
  error?: string;
  item: MediaItem | null;
  t: Translate;
}>();

const { positionMs } = useMediaSource('music');
const emit = defineEmits<{ retry: [] }>();
const scroller = ref<HTMLElement>();
const follow = ref(true);
const activeIndex = computed(() => {
  if (!props.lyrics?.synced) return -1;
  return activeLineIndex(props.lyrics.lines, positionMs.value);
});

function scrollToLine(index: number, smooth: boolean) {
  const el = scroller.value;
  const line = el?.querySelector<HTMLElement>(`[data-lyric="${index}"]`);
  if (!el || !line) return;
  const delta =
    line.getBoundingClientRect().top -
    el.getBoundingClientRect().top +
    line.offsetHeight / 2 -
    el.clientHeight / 2;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
  el.scrollTo({
    top: Math.max(0, el.scrollTop + delta),
    behavior: smooth && !reduced ? 'smooth' : 'auto',
  });
}
onMounted(() => {
  if (activeIndex.value >= 0) scrollToLine(activeIndex.value, false);
});
watch(activeIndex, async (index) => {
  if (!follow.value || index < 0) return;
  await nextTick();
  if (follow.value && index === activeIndex.value) scrollToLine(index, true);
});
watch(
  () => props.lyrics?.trackId,
  async () => {
    follow.value = true;
    await nextTick();
    if (activeIndex.value >= 0) scrollToLine(activeIndex.value, false);
    else if (scroller.value) scroller.value.scrollTop = 0;
  },
);
function pauseFollow() {
  follow.value = false;
}
function manualKey(event: KeyboardEvent) {
  if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key))
    pauseFollow();
}
function resumeFollow() {
  follow.value = true;
  if (activeIndex.value >= 0) scrollToLine(activeIndex.value, true);
}
</script>

<template>
  <div class="music-lyrics media-themed">
    <MediaArtworkBackground widget :src="item?.artwork" />
    <div class="lyrics-art">
      <MediaArtwork :src="item?.artwork" smooth eager size="min(32cqw, 55cqh, 320px)" />
      <strong>{{ item?.title }}</strong><span>{{ item?.subtitle }}</span>
    </div>
    <MediaContentState
      v-if="loading || error || !lyrics?.lines.length"
      :kind="error ? 'error' : loading ? 'loading' : 'empty'"
      :title="
        error
          ? mediaErrorMessage('music', error, t)
          : loading
            ? t('music.lyrics.loading')
            : t('music.lyrics.empty')
      "
      :action-label="error ? t('music.retry') : undefined"
      @action="emit('retry')"
    />
    <template v-else>
      <div
        ref="scroller"
        v-reveal-scrollbar
        class="music-lyrics-scroll desktop-app-scroll"
        :class="{ 'is-manual': !follow }"
        tabindex="0"
        role="region"
        :aria-label="t('music.lyrics')"
        @keydown="manualKey"
        @pointerdown.passive="pauseFollow"
        @wheel.passive="pauseFollow"
        @touchmove.passive="pauseFollow"
      >
        <p
          v-for="(line, index) in lyrics.lines"
          :key="index"
          :data-lyric="index"
          class="music-lyric-line"
          :class="{ 'is-active': index === activeIndex }"
        >
          {{ line.text }}
        </p>
      </div>
      <button
        v-if="!follow && lyrics.synced"
        type="button"
        class="music-lyrics-follow"
        @click="resumeFollow"
      >
        {{ t('music.lyrics.follow') }}
      </button>
    </template>
  </div>
</template>

<style scoped>
.music-lyrics {
  position: relative;
  container: lyrics / size;
  overflow: hidden;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: 42% minmax(0, 1fr);
  align-items: center;
  border-radius: 16px;
  min-height: 0;
  height: 100%;
  padding: 0 16px;
}

.music-lyrics::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: -1;
  background: radial-gradient(
    ellipse at 20% 42%,
    light-dark(#ffffff80, #ffffff14),
    transparent 62%
  );
}
.lyrics-art :deep(.media-artwork) {
  box-shadow:
    0 14px 38px #10132930,
    0 2px 6px #10132915;
}
.lyrics-art {
  display: grid;
  justify-items: center;
  gap: 6px;
  min-width: 0;
  padding-inline: 12px;
  --artwork-radius: 14px;
}
.lyrics-art strong,
.lyrics-art span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lyrics-art strong {
  margin-top: 10px;
  font-size: 17px;
}
.lyrics-art span {
  color: var(--media-secondary);
  font-size: 13px;
}
@container media-app (max-width:560px) {
  .music-lyrics {
    grid-template-columns: minmax(0, 1fr);
  }
  .lyrics-art {
    display: none;
  }
}
@container lyrics (max-height:260px) {
  .lyrics-art strong,
  .lyrics-art span {
    display: none;
  }
}
.music-lyrics-scroll {
  height: 100%;
  box-sizing: border-box;
  min-height: 0;
  overflow: hidden auto;
  padding: 0;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  mask-image: linear-gradient(transparent, black 14% 86%, transparent);
}

.music-lyric-line:first-child {
  margin-top: 44cqh;
}
.music-lyric-line:last-child {
  margin-bottom: 44cqh;
}
.music-lyric-line {
  margin: 0;
  padding: 7px 8px;
  border-radius: 8px;
  color: var(--media-secondary);
  opacity: 0.91;
  overflow-wrap: anywhere;
  font-size: clamp(17px, 2.55cqw, 26px);
  line-height: 1.5;
  text-align: start;
  white-space: pre-line;
  transition:
    color 160ms ease,
    transform 160ms ease;
}

.music-lyric-line.is-active {
  color: var(--media-ink);
  opacity: 1;
  font-weight: 700;
  transform: translateX(4px);
}

.music-lyrics-scroll.is-manual .music-lyric-line.is-active {
  color: var(--media-ink);
}

.music-lyrics-follow {
  position: absolute;
  inset-inline-end: 24px;
  bottom: 18px;
  padding: 6px 14px;
  border: 1px solid var(--meowv-os-divider);
  border-radius: 999px;
  background: var(--meowv-os-raised);
  color: var(--text);
  font-size: 12px;
  box-shadow: 0 6px 18px light-dark(rgb(20 34 54 / 14%), rgb(0 0 0 / 40%));
  cursor: pointer;
}

@media (prefers-reduced-motion: reduce) {
  .music-lyric-line {
    transition: none;
  }
}
</style>
