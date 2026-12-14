<script setup lang="ts">
import { UiIcon } from '@/shared/icons';

defineProps<{ added?: boolean; locate?: boolean }>();
</script>

<template>
  <button type="button" class="gallery-add">
    <span
      v-if="!locate || added"
      class="gallery-add-glyph"
      :class="{ 'gallery-add-glyph--added': added }"
      aria-hidden="true"
    >
      <UiIcon :name="added ? 'confirm' : 'add'" :size="15" :stroke="2.4" />
    </span>
  </button>
</template>

<style scoped>
.gallery-add {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
  touch-action: pan-y;
  cursor: grab;
}
.gallery-add:active {
  cursor: grabbing;
}
.gallery-add-glyph {
  position: absolute;
  top: -8px;
  left: -8px;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  color: var(--meowv-os-accent-ink);
  background: var(--meowv-os-accent);
  box-shadow: 0 2px 7px rgb(0 0 0 / 18%);
  opacity: 0;
  scale: 0.86;
  transition:
    opacity 160ms ease,
    scale 160ms var(--system-overlay-ease);
}
.gallery-add:is(:hover, :focus-visible) .gallery-add-glyph,
.gallery-add-glyph--added {
  opacity: 1;
  scale: 1;
}
.gallery-add .gallery-add-glyph:hover {
  scale: 1.08;
}
.gallery-add:active .gallery-add-glyph {
  scale: 0.92;
}
@media (hover: none), (any-pointer: coarse) {
  .gallery-add-glyph {
    opacity: 1;
    scale: 1;
  }
  .gallery-add-glyph::before {
    content: '';
    position: absolute;
    inset: -9px;
  }
}
[data-gallery-dragging] .gallery-add .gallery-add-glyph {
  opacity: 0;
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .gallery-add-glyph {
    transition: none;
  }
}
</style>
