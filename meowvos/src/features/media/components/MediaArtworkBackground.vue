<script setup lang="ts">
import { shallowRef, watch } from 'vue';
import { artworkTheme, type ArtworkTheme } from '../artworkTheme';

const props = withDefaults(
  defineProps<{ src?: string; live?: boolean; widget?: boolean; visible?: boolean }>(),
  { visible: true },
);
const emit = defineEmits<{ theme: [theme: ArtworkTheme | null] }>();
const neutralLayer = { key: 'neutral', colors: {} };
const layer = shallowRef<
  { key: string; colors?: Record<string, string>; image?: string; imageTint?: boolean } | undefined
>(props.widget ? neutralLayer : undefined);

function showTint(event: Event) {
  if (event.currentTarget instanceof HTMLImageElement) {
    event.currentTarget.classList.add('is-ready');
  }
}

watch(
  () => [props.src, !!props.live, !props.widget || props.visible] as const,
  async ([src, live, visible], _, onCleanup) => {
    if (!visible) return;
    let valid = true;
    onCleanup(() => {
      valid = false;
    });
    const result = src ? await artworkTheme(src, live) : null;
    if (!valid) return;
    const theme = result === 'unreadable' ? null : result;
    if (props.widget) emit('theme', theme);
    if (props.widget && src && result === 'unreadable') {
      layer.value = { key: `tint:${live}:${src}`, image: src, imageTint: true };
      return;
    }
    layer.value = theme
      ? {
          key: `${live}:${src}`,
          colors: { '--artwork-primary': theme.primary, '--artwork-secondary': theme.secondary },
          image: !props.widget && theme.canBlur ? src : undefined,
        }
      : props.widget
        ? neutralLayer
        : undefined;
  },
  { immediate: true },
);
</script>

<template>
  <div
    class="media-artwork-background"
    :class="{ 'is-live': live, 'media-artwork-background--widget': widget }"
    aria-hidden="true"
  >
    <Transition name="media-artwork-fade">
      <div
        v-if="layer"
        :key="layer.key"
        class="media-artwork-layer"
        :class="{ 'media-artwork-layer--image-tint': layer.imageTint }"
        :style="layer.colors"
      >
        <img v-if="layer.image" :src="layer.image" alt="" decoding="async" @load="showTint" />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
:global(.media-themed) {
  position: relative;
  isolation: isolate;
  --media-ink: light-dark(#161a20, #fcfcff);
  --media-secondary: light-dark(#303540, #eceef4);
  --media-button: light-dark(rgb(19 25 34 / 9%), rgb(245 249 255 / 12%));
  --media-button-hover: light-dark(rgb(19 25 34 / 14%), rgb(245 249 255 / 18%));
  --media-progress-track: light-dark(rgb(19 25 34 / 21%), rgb(245 249 255 / 23%));
  --media-progress-fill: var(--media-ink);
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
  opacity: 0.12;
  transform: scale(1.26);
}
.media-artwork-background--widget,
.media-artwork-background--widget.is-live {
  background: none;
  box-shadow: inset 0 0 0 1px light-dark(rgb(255 255 255 / 40%), rgb(255 255 255 / 14%));
}
.media-artwork-background--widget .media-artwork-layer {
  --media-panel-top: light-dark(
    color-mix(in srgb, var(--artwork-primary, #f4f5f6) 27%, #f4f5f6),
    color-mix(in srgb, var(--artwork-primary, #22262e) 34%, #171b20)
  );
  --media-panel-bottom: light-dark(
    color-mix(in srgb, var(--artwork-secondary, #e9ecf0) 26%, #e9ecf0),
    color-mix(in srgb, var(--artwork-secondary, #15191f) 29%, #15191f)
  );
  background: linear-gradient(
    148deg,
    color-mix(in srgb, var(--media-panel-top) var(--media-panel-alpha, 94%), transparent),
    color-mix(in srgb, var(--media-panel-bottom) var(--media-panel-alpha, 94%), transparent)
  );
}
.media-artwork-layer--image-tint img {
  position: absolute;
  inset: 0;
  display: block;
  object-fit: fill;
  filter: blur(clamp(18px, 26cqh, 42px)) saturate(1.65);
  opacity: 0;
  transform: scale(1.5);
}
.media-artwork-layer--image-tint:has(img.is-ready)::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    148deg,
    light-dark(rgb(244 245 246 / 78%), rgb(34 38 46 / 79%)),
    light-dark(rgb(233 236 240 / 89%), rgb(21 25 31 / 80%))
  );
}
.media-artwork-layer--image-tint img.is-ready {
  opacity: 0.85;
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .media-artwork-background {
    opacity: 1;
    --media-panel-alpha: 100%;
  }
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .media-artwork-background--widget {
    --media-panel-alpha: 100%;
  }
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
/* Keep the old glass tint under the incoming layer so the wallpaper cannot flash through. */
.media-artwork-background--widget .media-artwork-fade-leave-to {
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  .media-artwork-fade-enter-active,
  .media-artwork-fade-leave-active {
    transition: none;
  }
}
</style>
