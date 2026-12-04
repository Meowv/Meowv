<script setup lang="ts">
import { AppIcon } from '@/shared/icons';
import type { IconSource } from './icons';
import { useSiteIcon } from './useSiteIcon';

const props = withDefaults(
  defineProps<{
    item: IconSource;
    faviconBaseUrl: string;
    appearance: 'desktop' | 'dock' | 'folder' | 'explore';
    compact?: boolean;
  }>(),
  { compact: false },
);
const { icon, imageSrc, onImageError } = useSiteIcon(
  () => props.item,
  () => props.faviconBaseUrl,
);
</script>

<template>
  <span
    class="site-icon"
    :class="[`site-icon--${appearance}`, { 'site-icon--compact': compact }]"
    aria-hidden="true"
  >
    <img
      v-if="imageSrc"
      :src="imageSrc"
      alt=""
      :loading="appearance === 'dock' ? undefined : 'lazy'"
      decoding="async"
      draggable="false"
      @error="onImageError"
    />
    <AppIcon
      v-else-if="icon.kind === 'icon'"
      :name="icon.icon ?? 'default'"
      :size="compact ? '76%' : '100%'"
    />
    <span v-else-if="icon.kind === 'glyph'" class="site-icon__glyph">{{ icon.text }}</span>
    <span v-else class="site-icon__letter" :style="{ backgroundColor: icon.color }">{{
      icon.text
    }}</span>
  </span>
</template>

<style scoped>
.site-icon {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  container-type: size;
  line-height: 1;
}
.site-icon img {
  display: block;
  width: var(--site-icon-image-size, 100%);
  height: var(--site-icon-image-size, 100%);
  object-fit: contain;
}
.site-icon__letter {
  display: grid;
  place-items: center;
  width: var(--site-icon-letter-size, 100%);
  height: var(--site-icon-letter-size, 100%);
  border-radius: var(--site-icon-letter-radius, 25%);
  color: #fff;
  font-size: clamp(6px, 47cqmin, 26px);
  font-weight: 650;
}
.site-icon__glyph {
  font-size: clamp(8px, 58cqmin, 36px);
}
.site-icon--desktop {
  --site-icon-image-size: 72%;
}
.site-icon--dock {
  --site-icon-image-size: 86%;
  --site-icon-letter-size: 86%;
}
.site-icon--folder {
  overflow: hidden;
  border-radius: 3px;
}
.site-icon--folder .site-icon__glyph {
  font-size: clamp(8px, 50cqmin, 28px);
}
.site-icon--compact {
  --site-icon-image-size: 76%;
  --site-icon-letter-size: 76%;
  border-radius: 9px;
}
.site-icon--compact img {
  border-radius: 4px;
}
.site-icon--explore {
  --site-icon-image-size: 100%;
  --site-icon-letter-radius: 50%;
  width: 28px;
  height: 28px;
  flex: none;
}
.site-icon--explore .site-icon__glyph,
.site-icon--explore .site-icon__letter {
  font-size: 13px;
}
</style>
