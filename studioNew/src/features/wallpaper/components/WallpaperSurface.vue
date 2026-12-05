<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import {
  DEFAULT_WALLPAPER_COLOR,
  type WallpaperProfile,
  type WallpaperEffects,
} from '@/domain/wallpaper';
import { prepareWallpaper, type PreparedWallpaper } from '../runtime/media';

const props = defineProps<{
  profile: WallpaperProfile;
  scope: ScopedStorage | null;
  scopeVersion: number;
  covered?: boolean;
  still?: boolean;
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
const documentHidden = ref(false);
const reducedMotion = ref(false);
let mediaQuery: MediaQueryList | undefined;
let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
let controller = new AbortController();
let lastScope = -1;
let id = 0;

function refreshEnvironment() {
  documentHidden.value = document.hidden;
  reducedMotion.value = mediaQuery?.matches ?? false;
}
onMounted(() => {
  mediaQuery =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
  refreshEnvironment();
  document.addEventListener('visibilitychange', refreshEnvironment);
  mediaQuery?.addEventListener('change', refreshEnvironment);
});

const play = computed(
  () =>
    !props.still &&
    !reducedMotion.value &&
    (effects.value.playback === 'always' ||
      (!documentHidden.value && (effects.value.playback !== 'performance' || !props.covered))),
);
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
  controller.abort();
  clearLayers();
  document.removeEventListener('visibilitychange', refreshEnvironment);
  mediaQuery?.removeEventListener('change', refreshEnvironment);
});

const layers = computed(() =>
  [outgoing.value, active.value].filter((layer): layer is Layer => !!layer),
);
const failed = ref<number>();

function showFrame(layer: Layer): void {
  if (layer === active.value) firstFrameReady.value = true;
}

function failImage(layer: Layer): void {
  if (layer !== active.value) return;
  showFrame(layer);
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
  } else {
    showFrame(layer);
  }
}

function layerStyle(profile: WallpaperEffects) {
  return {
    filter: `brightness(${profile.brightness / 100}) blur(${profile.blur}px)`,
    objectFit: profile.fit === 'center' ? ('none' as const) : profile.fit,
    inset: `-${profile.blur * 2}px`,
    width: `calc(100% + ${profile.blur * 4}px)`,
    height: `calc(100% + ${profile.blur * 4}px)`,
  };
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
      :class="{
        'wallpaper-enter': layer === active && fadeIn && duration,
        'wallpaper-zoom': effects.transition === 'zoom',
      }"
      :style="{ '--wallpaper-duration': duration + 'ms' }"
    >
      <span
        v-if="layer.resource.kind === 'color'"
        class="wallpaper-media"
        :style="{ ...layerStyle(effects), backgroundColor: layer.resource.color }"
      />
      <img
        v-else-if="layer.resource.kind === 'image'"
        class="wallpaper-media"
        :style="layerStyle(effects)"
        :src="layer.resource.url"
        alt=""
        referrerpolicy="no-referrer"
        @load="showFrame(layer)"
        @error="failImage(layer)"
      />
      <video
        v-else-if="failed !== layer.id"
        class="wallpaper-media"
        :style="layerStyle(effects)"
        :src="layer.resource.url"
        :poster="layer.resource.poster"
        :data-active-wallpaper="layer === active ? '' : undefined"
        muted
        loop
        playsinline
        preload="auto"
        @loadeddata="showFrame(layer)"
        @error="failVideo(layer)"
      />
      <img
        v-else-if="layer.resource.poster"
        class="wallpaper-media"
        :style="layerStyle(effects)"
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
