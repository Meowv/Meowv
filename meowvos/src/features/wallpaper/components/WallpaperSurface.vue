<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  DEFAULT_WALLPAPER_COLOR,
  wallpaperUrlIsAllowed,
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
  waitForBootFrame: boolean;
}
const active = shallowRef<Layer>();
const bootVisualReady = ref(false);
const bootFallback = ref(false);
const frameId = ref<number>();
const startupSource = props.bootBackdrop ? props.profile.source : undefined;
const bootPosterFinished = ref(false);
const bootPoster = computed(() => {
  const source = props.profile.source;
  if (
    bootPosterFinished.value ||
    source !== startupSource ||
    !('posterUrl' in source) ||
    source.mediaType !== 'video'
  )
    return undefined;
  return source.posterUrl && wallpaperUrlIsAllowed(source.posterUrl) ? source.posterUrl : undefined;
});
const posterReady = ref(false);
const outgoing = shallowRef<Layer>();
const fadeIn = ref(false);
const switchPending = ref(false);
const SWITCH_FRAME_TIMEOUT = 2000;
const effects = computed(() => props.profile.effects);
const { canPlay, reducedMotion } = useWallpaperPlayback(
  () => effects.value.playback,
  () => Boolean(props.covered),
);
let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
let switchTimer: ReturnType<typeof setTimeout> | undefined;
let controller = new AbortController();
let lastScope = -1;
let id = 0;

const play = computed(() => !props.still && !props.paused && canPlay.value);
const duration = computed(() =>
  reducedMotion.value || effects.value.transition === 'none'
    ? 0
    : effects.value.transition === 'fade'
      ? 600
      : 750,
);
const surface = ref<HTMLElement>();
const contrast = useWallpaperContrast(
  surface,
  () => props.contrastStripHeight ?? 0,
  () => active.value?.resource,
  () => effects.value,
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
  clearTimeout(switchTimer);
  switchPending.value = false;
  outgoing.value?.resource.release();
  outgoing.value = undefined;
}

function beginSwitchEnter(layer: Layer): void {
  if (layer !== active.value || !switchPending.value) return;
  clearTimeout(switchTimer);
  switchPending.value = false;
  frameId.value = layer.id;
  fadeIn.value = duration.value > 0;
  if (fadeIn.value) cleanupTimer = setTimeout(clearOutgoing, duration.value + 64);
  else clearOutgoing();
}
function clearLayers() {
  clearOutgoing();
  active.value?.resource.release();
  active.value = undefined;
}

function showBootFallback(): void {
  if (bootVisualReady.value) return;
  bootFallback.value = true;
  bootVisualReady.value = true;
}

async function waitForVisualReady(timeoutMs: number, signal: AbortSignal): Promise<void> {
  if (!bootVisualReady.value && !signal.aborted) {
    await new Promise<void>((resolve) => {
      const stop = watch(bootVisualReady, finish);
      const timer = window.setTimeout(showBootFallback, timeoutMs);
      signal.addEventListener('abort', finish, { once: true });
      function finish() {
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        stop();
        resolve();
      }
    });
  }
  await nextTick();
}

watch(
  [
    () => props.profile.source,
    () => props.scopeVersion,
    () => props.scope,
    () => props.deferInitialColor,
  ],
  async ([source, version, , deferColor]) => {
    controller.abort();
    controller = new AbortController();
    const signal = controller.signal;
    if (lastScope !== version) clearLayers();
    lastScope = version;
    if (deferColor && source.kind === 'color') return;
    try {
      const resource = await prepareWallpaper(source, signal);
      if (signal.aborted) {
        resource.release();
        return;
      }
      const animate = duration.value > 0 && !!active.value;
      clearOutgoing();
      fadeIn.value = false;
      if (animate) {
        switchPending.value = true;
        outgoing.value = active.value;
      } else active.value?.resource.release();
      const waitForBootFrame = Boolean(
        props.bootBackdrop && frameId.value === undefined && resource.kind !== 'color',
      );
      const layer: Layer = { id: ++id, resource, waitForBootFrame };
      active.value = layer;
      if (resource.kind === 'color') {
        frameId.value = layer.id;
        bootVisualReady.value = true;
        if (switchPending.value) beginSwitchEnter(layer);
      } else if (switchPending.value) {
        switchTimer = setTimeout(() => beginSwitchEnter(layer), SWITCH_FRAME_TIMEOUT);
      }
      emit('availability', true);
    } catch {
      if (!signal.aborted) {
        showBootFallback();
        emit('availability', false);
      }
    }
  },
  { immediate: true },
);
watch([active, play], updateVideo);
watch(reducedMotion, (value) => {
  if (value) {
    clearOutgoing();
    fadeIn.value = false;
  }
});
onBeforeUnmount(() => {
  controller.abort();
  clearLayers();
});

const layers = computed(() =>
  [outgoing.value, active.value].filter((layer): layer is Layer => !!layer),
);
const failed = ref<number>();
const hasVideo = computed(
  () => active.value?.resource.kind === 'video' && failed.value !== active.value.id,
);
const isDynamic = computed(
  () => 'mediaType' in props.profile.source && props.profile.source.mediaType === 'video',
);
const menuBarPoster = computed(() => {
  const resource = active.value?.resource;
  if (resource?.kind !== 'video' || !resource.poster) return;
  return {
    url: resource.poster,
    fit: wallpaperMediaStyle(effects.value).objectFit,
    brightness: effects.value.brightness,
  };
});
defineExpose({
  hasVideo,
  menuBarForeground: contrast.foreground,
  menuBarPoster,
  waitForVisualReady,
});

function showFrame(layer: Layer): void {
  if (layer !== active.value) return;
  if (switchPending.value) beginSwitchEnter(layer);
  frameId.value = layer.id;
  bootVisualReady.value = true;
  if (!layer.waitForBootFrame || !bootFallback.value || !duration.value) {
    bootPosterFinished.value = true;
  }
  contrast.sample();
}

function finishEnter(layer: Layer): void {
  if (layer !== active.value || frameId.value !== layer.id) return;
  bootPosterFinished.value = true;
  contrast.sample();
}

async function showImageFrame(layer: Layer, event: Event): Promise<void> {
  const image = event.currentTarget as HTMLImageElement;
  if (layer.waitForBootFrame && image.decode) {
    try {
      await image.decode();
    } catch {
      failImage(layer);
      return;
    }
  }
  showFrame(layer);
}

async function showPoster(event: Event): Promise<void> {
  const image = event.currentTarget as HTMLImageElement;
  try {
    await image.decode?.();
  } catch {
    return;
  }
  if (image.getAttribute('src') !== bootPoster.value) return;
  posterReady.value = true;
  showBootFallback();
}

function fillImage(layer: Layer): string | undefined {
  const { resource } = layer;
  const url =
    resource.kind === 'image'
      ? resource.url
      : resource.kind === 'video'
        ? resource.poster
        : undefined;
  return url ? `url("${encodeURI(url).replace(/["']/g, '')}")` : undefined;
}

function failImage(layer: Layer): void {
  if (layer !== active.value) return;
  showBootFallback();
  contrast.useFallback();
  emit('availability', false);
}

function failVideo(layer: Layer): void {
  emit('availability', false);
  if (layer === active.value && outgoing.value) {
    const previous = outgoing.value;
    clearTimeout(cleanupTimer);
    clearTimeout(switchTimer);
    switchPending.value = false;
    outgoing.value = undefined;
    active.value = previous;
    frameId.value = previous.id;
    fadeIn.value = false;
    layer.resource.release();
  } else if ('poster' in layer.resource && layer.resource.poster) {
    failed.value = layer.id;
  } else if (layer === active.value) {
    failed.value = layer.id;
    showBootFallback();
    contrast.useFallback();
  }
}
</script>

<template>
  <div
    ref="surface"
    class="wallpaper-surface"
    aria-hidden="true"
    :style="{ backgroundColor: DEFAULT_WALLPAPER_COLOR }"
    data-wallpaper-surface
    :data-boot-dynamic-wallpaper="isDynamic ? '' : undefined"
  >
    <img
      v-if="bootPoster"
      class="wallpaper-media"
      :class="{ 'wallpaper-waiting-frame': !posterReady }"
      :style="wallpaperMediaStyle(effects)"
      :src="bootPoster"
      alt=""
      referrerpolicy="no-referrer"
      @load="showPoster"
      @error="posterReady = false"
    />
    <div
      v-for="layer in layers"
      :key="layer.id"
      class="wallpaper-layer"
      :data-active-wallpaper-layer="layer === active ? '' : undefined"
      :class="{
        'wallpaper-waiting-frame':
          layer === active && frameId !== layer.id && (layer.waitForBootFrame || switchPending),
        'wallpaper-enter':
          layer === active &&
          duration &&
          (fadeIn || (layer.waitForBootFrame && frameId === layer.id && bootFallback)),
        'wallpaper-zoom': effects.transition === 'zoom',
        'wallpaper-has-blur': effects.blur > 0,
      }"
      :style="{
        '--wallpaper-duration': duration + 'ms',
        ...(fillImage(layer) ? { backgroundImage: fillImage(layer) } : {}),
      }"
      @animationend.self="finishEnter(layer)"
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
        @load="showImageFrame(layer, $event)"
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
        @load="showImageFrame(layer, $event)"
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
.wallpaper-waiting-frame {
  opacity: 0;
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
