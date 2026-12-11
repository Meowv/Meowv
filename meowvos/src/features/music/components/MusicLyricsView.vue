<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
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

const scroller = ref<HTMLElement>();
const follow = ref(true);
const activeIndex = computed(() => {
  if (!props.lyrics?.synced) return -1;
  return activeLineIndex(props.lyrics.lines, props.positionMs);
});

watch(activeIndex, async (index) => {
  if (!follow.value || index < 0 || !scroller.value) return;
  await nextTick();
  const line = scroller.value.querySelector<HTMLElement>(`[data-lyric="${index}"]`);
  line?.scrollIntoView({ block: 'center', behavior: 'smooth' });
});

function pauseFollow() {
  follow.value = false;
}

function resumeFollow() {
  follow.value = true;
  const index = activeIndex.value;
  if (index < 0 || !scroller.value) return;
  scroller.value
    .querySelector<HTMLElement>(`[data-lyric="${index}"]`)
    ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
</script>

<template>
  <div class="music-lyrics">
    <p v-if="loading" class="music-lyrics-state">{{ t('music.lyrics.loading') }}</p>
    <p v-else-if="error" class="music-lyrics-state">{{ t('music.error.' + error) }}</p>
    <p v-else-if="!lyrics?.lines.length" class="music-lyrics-state">
      {{ t('music.lyrics.empty') }}
    </p>
    <template v-else>
      <div
        ref="scroller"
        class="music-lyrics-scroll"
        :class="{ 'is-manual': !follow }"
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
  padding: 32% 0 40%;
  scrollbar-width: thin;
}

.music-lyric-line {
  margin: 0;
  padding: 7px 8px;
  border-radius: 8px;
  color: var(--text-subtle);
  font-size: 14px;
  line-height: 1.5;
  text-align: center;
  white-space: pre-line;
  transition:
    color 160ms ease,
    transform 160ms ease;
}

.music-lyric-line.is-active {
  color: var(--text);
  font-size: 16px;
  font-weight: 600;
  transform: scale(1.01);
}

.music-lyrics.is-manual .music-lyric-line.is-active {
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
