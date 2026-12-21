<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { MediaArtwork, MediaArtworkBackground, MediaContentState } from '@/features/media';
import { UiIcon } from '@/shared/icons';
import type { Translate } from '@/i18n';
import type { MediaPhase } from '@/domain/media';
import { formatDuration } from '../format';
import type { MusicQueue } from '../queue';
const props = defineProps<{
  queue: Pick<MusicQueue, 'preview' | 'repeat' | 'shuffle'>;
  currentId: string | null;
  phase: MediaPhase;
  t: Translate;
}>();
const emit = defineEmits<{
  play: [index: number];
  remove: [index: number];
  clear: [];
  browse: [];
}>();
const root = ref<HTMLElement>();

const preview = computed(() => props.queue.preview(props.currentId));
const now = computed(() => preview.value.now);
const groups = computed(() => {
  const { items, earlier } = preview.value;
  const { repeat, shuffle } = props.queue;
  let label = 'music.queueUpcoming';
  if (!now.value) label = 'music.queueList';
  else if (shuffle) label = repeat === 'one' ? 'music.queueManualShuffle' : 'music.queueShuffle';
  else if (repeat === 'one') label = 'music.queueManual';
  // 保持列表挂载，清空或移除最后一行时仍能执行离场动画。
  return [
    { label, rows: items, visible: !!(items.length || earlier.length) },
    { label: 'music.queueEarlier', rows: earlier, visible: !!earlier.length },
  ];
});
// 清空前一次性测量，避免边移除边测量导致屏幕外的行也参与动画。
const visibleRows = new WeakSet<Element>();
function markVisibleRows() {
  const clip = root.value?.parentElement?.getBoundingClientRect();
  if (!clip || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  root.value?.querySelectorAll('.music-queue-item').forEach((row) => {
    const box = row.getBoundingClientRect();
    if (box.top < clip.bottom && box.bottom > clip.top) visibleRows.add(row);
  });
}
function clear() {
  markVisibleRows();
  emit('clear');
}
function leaving(row: Element) {
  if (visibleRows.delete(row)) row.classList.add('dissolving');
  row.setAttribute('inert', '');
}
async function remove(index: number, event: MouseEvent) {
  const row = (event.currentTarget as HTMLElement).closest('.music-queue-item');
  if (row) visibleRows.add(row);
  const position = groups.value.flatMap(({ rows }) => rows).findIndex((row) => row.index === index);
  emit('remove', index);
  await nextTick();
  const buttons = root.value?.querySelectorAll<HTMLButtonElement>(
    '[data-queue-play]:not([inert] *)',
  );
  if (buttons?.length)
    buttons[Math.min(position, buttons.length - 1)]?.focus({ preventScroll: true });
  else root.value?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
}
</script>
<template>
  <div ref="root" class="music-queue">
    <section v-if="now" class="music-queue-now media-themed" :aria-label="t('music.nowPlaying')">
      <MediaArtworkBackground widget :src="now.track.coverUrl ?? undefined" />
      <button
        type="button"
        class="music-queue-play"
        aria-current="true"
        @click="emit('play', now.index)"
      >
        <MediaArtwork :src="now.track.coverUrl ?? undefined" icon="music" :size="52" eager />
        <span class="media-row-copy"
          ><strong>{{ now.track.title }}</strong
          ><small>{{ now.track.artists.join(' / ') || t('music.artistUnknown') }}</small></span
        >
        <small>{{ t('media.status.' + phase) }}</small>
      </button>
    </section>
    <MediaContentState
      v-if="!now && !preview.items.length"
      kind="empty"
      :title="t('music.queueEmpty')"
      :action-label="t('music.browse')"
      @action="emit('browse')"
    />
    <template v-for="({ label, rows, visible }, groupIndex) in groups" :key="groupIndex">
      <header v-if="visible" class="music-queue-head">
        <span>{{ t(label, { count: rows.length }) }}</span>
        <div v-if="groupIndex === 0" class="music-queue-clear">
          <span>{{ t('music.queueClear') }}</span>
          <button
            type="button"
            :title="t('music.queueClear')"
            :aria-label="t('music.queueClear')"
            @click="clear"
          >
            <UiIcon name="queue-clear" :size="18" />
          </button>
        </div>
      </header>
      <TransitionGroup
        tag="ul"
        :aria-label="t(label, { count: rows.length })"
        name="queue"
        @before-leave="leaving"
        @leave-cancelled="
          (row) => {
            row.removeAttribute('inert');
            row.classList.remove('dissolving');
          }
        "
      >
        <li v-for="{ track, index } in rows" :key="track.id" class="music-queue-item">
          <button
            type="button"
            class="music-queue-play media-row"
            data-queue-play
            @click="emit('play', index)"
          >
            <span class="music-queue-index">{{ index + 1 }}</span><MediaArtwork
              :src="track.coverUrl ?? undefined"
              icon="music"
              :size="36"
            />
            <span class="media-row-copy"
              ><strong>{{ track.title }}</strong
              ><small>{{ track.artists.join(' / ') || t('music.artistUnknown') }}</small></span
            >
            <span class="music-queue-time">{{
              formatDuration(track.durationMs, t('music.durationUnknown'))
            }}</span>
          </button>
          <button
            type="button"
            class="music-queue-remove"
            :aria-label="t('music.removeNamedTrack', { title: track.title })"
            :title="t('music.removeNamedTrack', { title: track.title })"
            @click="remove(index, $event)"
          >
            <UiIcon name="delete" :size="16" />
          </button>
        </li>
      </TransitionGroup>
    </template>
  </div>
</template>
<style scoped>
.music-queue {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  padding: 0 var(--media-inset) 16px;
}
.music-queue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-muted);
}
.music-queue-clear {
  display: flex;
  align-items: center;
  gap: 6px;
}
.music-queue-head button,
.music-queue-remove {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border: 0;
  background: none;
  border-radius: 9px;
  cursor: pointer;
  color: var(--text-secondary);
}
.music-queue-head button:hover,
.music-queue-remove:hover {
  background: var(--meowv-os-hover);
  color: var(--meowv-os-danger);
}
.music-queue-now {
  overflow: hidden;
  border-radius: 15px;
}
.music-queue-now .music-queue-play {
  padding: 14px;
  gap: 14px;
  color: inherit;
}
.music-queue-now .media-row-copy strong {
  font-size: var(--text-headline-size);
}
.music-queue-now .media-row-copy small {
  color: var(--media-secondary);
}
.music-queue-head {
  font-weight: 600;
  font-size: var(--text-caption-size);
  padding: 2px 0 0 8px;
}
.music-queue ul:empty {
  display: none;
}
.music-queue ul {
  display: grid;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.music-queue-item {
  display: flex;
  align-items: center;
  gap: 4px;
}
.music-queue-play {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
  min-height: 50px;
  padding: 6px 8px;
  border: 0;
  border-radius: 9px;
  color: var(--text);
  text-align: start;
  background: transparent;
  cursor: pointer;
}
.music-queue-play > small {
  color: var(--text-muted);
  font-size: var(--text-micro-size);
}
.music-queue-index {
  flex: none;
  width: 20px;
  color: var(--text-muted);
  font-size: var(--text-micro-size);
}
.music-queue-time {
  color: var(--text-muted);
  font-size: var(--text-micro-size);
}
.music-queue-time {
  font-variant-numeric: tabular-nums;
}
.music-queue-item {
  position: relative;
  min-width: 0;
}
.music-queue-item[inert]:not(.dissolving) {
  display: none;
}
@media (prefers-reduced-motion: no-preference) {
  .queue-leave-active.dissolving {
    transition:
      opacity 0.32s ease,
      max-height 0.32s ease 0.1s;
    max-height: 64px;
    pointer-events: none;
  }
  .queue-leave-to.dissolving {
    opacity: 0;
    max-height: 0;
  }
  .dissolving .music-queue-play {
    animation: queue-out 0.28s ease-out both;
  }
  .dissolving::after {
    content: '';
    position: absolute;
    left: 57px;
    top: 50%;
    width: 3px;
    height: 3px;
    border-radius: 50%;
    color: var(--meowv-os-accent);
    background: currentColor;
    box-shadow:
      -6px 7px,
      5px -8px,
      12px 9px,
      19px -3px,
      -7px -4px,
      3px 3px,
      25px 4px,
      13px -12px,
      33px -6px;
    animation: queue-dust 0.36s ease-out both;
  }
  @keyframes queue-out {
    to {
      opacity: 0;
      transform: translateX(14px);
    }
  }
  @keyframes queue-dust {
    from {
      transform: scale(0.35);
    }
    to {
      transform: translate(24px, -8px) scale(1.7);
      opacity: 0;
    }
  }
}
@media (hover: hover) and (pointer: fine) {
  .music-queue-remove {
    opacity: 0;
  }
  .music-queue-item:hover .music-queue-remove,
  .music-queue-item:focus-within .music-queue-remove {
    opacity: 1;
  }
}
@container media-app (max-width:580px) {
  .music-queue {
    padding-inline: 10px;
  }
}
</style>
