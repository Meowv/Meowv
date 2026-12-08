<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  DEFAULT_WALLPAPER_COLOR,
  type WallpaperProfile,
} from '@/domain/wallpaper';
import { prepareWallpaper, type PreparedWallpaper } from '../runtime/media';
import { useWallpaperContrast } from '../runtime/menuBarContrast';
import { wallpaperMediaStyle } from '../runtime/mediaStyle';
import { useWallpaperPlayback } from '../runtime/useWallpaperPlayback';

const props = defineProps<{
  profile: WallpaperProfile;
  scope: ScopedStorage | null;
  scopeVersion: number;
  covered?: boolean;
  still?: boolean;
  paused?: boolean;
  contrastStripHeight?: number;
  bootBackdrop?: boolean;
  deferInitialColor?: boolean;
}>();

const emit = defineEmits<{ availability: [available: boolean] }>();

interface Layer {
  id: number;
  resource: PreparedWallpaper;
}
const active = shallowRef<Layer>();
const firstFrameReady = ref(false);
const outgoing = shallowRef<Layer>();
const fadeIn = ref(false);
const effects = computed(() => props.profile.effects);
const { canPlay, reducedMotion } = useWallpaperPlayback(() => effects.value.playback, () => Boolean(props.covered));
let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
let controller = new AbortController();
let lastScope = -1;
let id = 0;

const play = computed(() => !props.still && !props.paused && canPlay.value);
const duration = computed(() =>
  reducedMotion.value ||
  effects.value.transition === 'none' ||
  effects.value.playback === 'performance'
    ? 0
    : effects.value.transition === 'fade'
      ? 600
      : 750,
);
const surface = ref<HTMLElement>();
const contrast = useWallpaperContrast(
  surface, () => props.contrastStripHeight ?? 0, () => active.value?.resource, () => effects.value,
);
async function updateVideo() {
  await nextTick();
  for (const player of surface.value?.querySelectorAll('video') ?? []) {
    if (play.value && player.hasAttribute('data-active-wallpaper'))
      void player.play().catch(() => {});
    else player.pause();
  }
}

function clearOutgoing() {
  clearTimeout(cleanupTimer);
  outgoing.value?.resource.release();
  outgoing.value = undefined;
}
function clearLayers() {
  clearOutgoing();
  active.value?.resource.release();
  active.value = undefined;
}
watch(
  [() => props.profile.source, () => props.scopeVersion, () => props.scope, () => props.deferInitialColor],
  async ([source, version, scope, deferColor]) => {
    controller.abort();
    controller = new AbortController();
    const signal = controller.signal;
    if (lastScope !== version) clearLayers();
    lastScope = version;
    if (props.bootBackdrop && !firstFrameReady.value && deferColor && source.kind === 'color') return;
    try {
      const resource = await prepareWallpaper(source, scope, signal);
      if (signal.aborted) {
        resource.release();
        return;
      }
      clearOutgoing();
      fadeIn.value = duration.value > 0 && !!active.value;
      if (fadeIn.value) outgoing.value = active.value;
      else active.value?.resource.release();
      active.value = { id: ++id, resource };
      if (resource.kind === 'color') firstFrameReady.value = true;
      emit('availability', true);
      if (outgoing.value) cleanupTimer = setTimeout(clearOutgoing, duration.value + 64);
    } catch {
      if (!signal.aborted) {
        firstFrameReady.value = true;
        emit('availability', false);
      }
    }
  },
  { immediate: true },
);
watch([active, play], updateVideo);
watch(reducedMotion, (value) => {
  if (value) clearOutgoing();
});
onBeforeUnmount(() => {
  contrast.reset();
  controller.abort();
  clearLayers();
});

const layers = computed(() =>
  [outgoing.value, active.value].filter((layer): layer is Layer => !!layer),
);
const failed = ref<number>();
const hasVideo = computed(() => active.value?.resource.kind === 'video' && failed.value !== active.value.id);
defineExpose({ hasVideo, darkInk: contrast.darkInk });

function showFrame(layer: Layer): void {
  if (layer !== active.value) return;
  firstFrameReady.value = true;
  contrast.sample();
}

function sampleVideoFrame(layer: Layer): void {
  if (layer === active.value) contrast.sampleVideoFrame();
}

function fillImage(layer: Layer): string | undefined {
  const { resource } = layer
  const url = resource.kind === 'image' ? resource.url
    : resource.kind === 'video' ? resource.poster : undefined
  return url ? `url("${encodeURI(url).replace(/["']/g, '')}")` : undefined
}

function failImage(layer: Layer): void {
  if (layer !== active.value) return;
  showFrame(layer);
  contrast.darkInk.value = false;
  emit('availability', false);
}

function failVideo(layer: Layer): void {
  emit('availability', false);
  if (layer === active.value && outgoing.value) {
    const previous = outgoing.value;
    clearTimeout(cleanupTimer);
    outgoing.value = undefined;
    active.value = previous;
    fadeIn.value = false;
    layer.resource.release();
  } else if ('poster' in layer.resource && layer.resource.poster) {
    failed.value = layer.id;
  } else if (layer === active.value) {
    showFrame(layer);
    contrast.darkInk.value = false;
  }
}

</script>

<template>
  <div
    ref="surface"
    class="wallpaper-surface"
    aria-hidden="true"
    :style="{ backgroundColor: bootBackdrop && !firstFrameReady ? '#000' : DEFAULT_WALLPAPER_COLOR }"
    data-wallpaper-surface
  >
    <div
      v-for="layer in layers"
      :key="layer.id"
      class="wallpaper-layer"
      :data-active-wallpaper-layer="layer === active ? '' : undefined"
      :class="{
        'wallpaper-enter': layer === active && fadeIn && duration,
        'wallpaper-zoom': effects.transition === 'zoom',
        'wallpaper-has-blur': effects.blur > 0,
      }"
      :style="{
        '--wallpaper-duration': duration + 'ms',
        ...(fillImage(layer) ? { backgroundImage: fillImage(layer) } : {}),
      }"
    >
      <span
        v-if="layer.resource.kind === 'color'"
        class="wallpaper-media"
        :style="{ ...wallpaperMediaStyle(effects), backgroundColor: layer.resource.color }"
      />
      <img
        v-else-if="layer.resource.kind === 'image'"
        class="wallpaper-media"
        :style="wallpaperMediaStyle(effects)"
        :src="layer.resource.url"
        alt=""
        referrerpolicy="no-referrer"
        @load="showFrame(layer)"
        @error="failImage(layer)"
      />
      <video
        v-else-if="failed !== layer.id"
        class="wallpaper-media"
        :style="wallpaperMediaStyle(effects)"
        :src="layer.resource.url"
        :poster="layer.resource.poster"
        :data-active-wallpaper="layer === active ? '' : undefined"
        muted
        loop
        playsinline
        preload="auto"
        @loadeddata="showFrame(layer)"
        @timeupdate="sampleVideoFrame(layer)"
        @seeked="showFrame(layer)"
        @error="failVideo(layer)"
      />
      <img
        v-else-if="layer.resource.poster"
        class="wallpaper-media"
        :style="wallpaperMediaStyle(effects)"
        :src="layer.resource.poster"
        alt=""
        referrerpolicy="no-referrer"
        @load="showFrame(layer)"
        @error="failImage(layer)"
      />
    </div>
  </div>
</template>

<style scoped>
.wallpaper-surface,
.wallpaper-layer,
.wallpaper-media {
  position: absolute;
  inset: 0;
}
.wallpaper-surface {
  overflow: hidden;
  pointer-events: none;
}
.wallpaper-layer {
  background-position: center;
  background-size: cover;
}
.wallpaper-has-blur::before {
  content: '';
  position: absolute;
  inset: -80px;
  background: inherit;
  filter: blur(48px) brightness(0.85);
  transform: scale(1.05);
}
.wallpaper-media {
  width: 100%;
  height: 100%;
}
.wallpaper-enter {
  animation: wallpaper-fade var(--wallpaper-duration) ease-in-out both;
}
.wallpaper-enter.wallpaper-zoom {
  animation-name: wallpaper-zoom;
}
@keyframes wallpaper-fade {
  from {
    opacity: 0;
  }
}
@keyframes wallpaper-zoom {
  from {
    opacity: 0;
    transform: scale(1.04);
  }
}
</style>
