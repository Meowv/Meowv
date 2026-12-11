<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { MediaContentState, mediaErrorMessage } from '@/features/media';
import type { Translate } from '@/i18n';
import { activeLineIndex } from '../services/lyrics';
import type { MusicLyrics } from '../types';

const props = defineProps<{
  lyrics: MusicLyrics | null;
  loading: boolean;
  error?: string;
  positionMs: number;
  t: Translate;
}>();

const emit = defineEmits<{ retry: [] }>();
const scroller = ref<HTMLElement>();
const follow = ref(true);
const activeIndex = computed(() => {
  if (!props.lyrics?.synced) return -1;
  return activeLineIndex(props.lyrics.lines, props.positionMs);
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
  <div class="music-lyrics">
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
        class="music-lyrics-scroll"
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
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  padding: 0 18px 12px;
}

.music-lyrics-state {
  display: grid;
  place-items: center;
  min-height: 200px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
}

.music-lyrics-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 45cqh 0;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.music-lyric-line {
  margin: 0;
  padding: 7px 8px;
  border-radius: 8px;
  color: var(--text-subtle);
  font-size: 18px;
  line-height: 1.5;
  text-align: center;
  white-space: pre-line;
  transition:
    color 160ms ease,
    transform 160ms ease;
}

.music-lyric-line.is-active {
  color: var(--text);
  font-weight: 650;
  background: var(--meowv-os-selected);
}

.music-lyrics-scroll.is-manual .music-lyric-line.is-active {
  color: var(--text-secondary);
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
