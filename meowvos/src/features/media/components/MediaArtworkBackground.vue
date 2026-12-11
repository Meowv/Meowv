<script setup lang="ts">
import { shallowRef, watch } from 'vue';
import { artworkTheme } from '../artworkTheme';

const props = defineProps<{ src?: string; live?: boolean }>();
const layer = shallowRef<{ key: string; colors: Record<string, string>; image?: string }>();

watch(
  () => [props.src, !!props.live] as const,
  async ([src, live], _, onCleanup) => {
    let valid = true;
    onCleanup(() => {
      valid = false;
    });
    if (!src) {
      layer.value = undefined;
      return;
    }
    const theme = await artworkTheme(src, live);
    if (!valid) return;
    layer.value = theme
      ? {
          key: `${live}:${src}`,
          colors: { '--artwork-primary': theme.primary, '--artwork-secondary': theme.secondary },
          image: theme.canBlur ? src : undefined,
        }
      : undefined;
  },
  { immediate: true },
);
</script>

<template>
  <div class="media-artwork-background" :class="{ 'is-live': live }" aria-hidden="true">
    <Transition name="media-artwork-fade">
      <div v-if="layer" :key="layer.key" class="media-artwork-layer" :style="layer.colors">
        <img v-if="layer.image" :src="layer.image" alt="" decoding="async" />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
:global(.media-themed) {
  position: relative;
  isolation: isolate;
  --media-ink: light-dark(#1d1930, #fcf7ff);
  --media-secondary: light-dark(#4d465a, #d7cde3);
  --media-button: light-dark(rgb(59 38 83 / 12%), rgb(245 230 255 / 19%));
  --media-button-hover: light-dark(rgb(59 38 83 / 23%), rgb(245 230 255 / 30%));
  --media-progress-track: light-dark(rgb(47 31 68 / 20%), rgb(245 230 255 / 25%));
  --media-progress-fill: light-dark(#58417b, #e7d4ff);
  color: var(--media-ink);
}
.media-artwork-background,
.media-artwork-layer {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}
.media-artwork-background {
  z-index: -1;
  opacity: var(--widget-fill-opacity, 1);
  background: linear-gradient(145deg, light-dark(#f4effa, #242239), light-dark(#dedfec, #181c29));
}
.media-artwork-background.is-live {
  background: linear-gradient(145deg, light-dark(#e2f3ef, #16322f), light-dark(#dce6ef, #1a2635));
}
.media-artwork-layer {
  background:
    radial-gradient(
      ellipse at 5% 0%,
      color-mix(in oklab, var(--artwork-primary) 46%, light-dark(#fff, #222530)),
      transparent 75%
    ),
    linear-gradient(
      142deg,
      light-dark(#f0f0f3, #242733),
      color-mix(in oklab, var(--artwork-secondary) 40%, light-dark(#f7f7fa, #171a26))
    );
}
.media-artwork-layer img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(22px);
  opacity: 0.24;
  transform: scale(1.26);
}
.media-artwork-fade-enter-active,
.media-artwork-fade-leave-active {
  transition: opacity 450ms ease;
}
.media-artwork-fade-enter-active {
  z-index: 1;
}
.media-artwork-fade-enter-from,
.media-artwork-fade-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .media-artwork-fade-enter-active,
  .media-artwork-fade-leave-active {
    transition: none;
  }
}
</style>
