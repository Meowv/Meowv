<script setup lang="ts">
import { useSiteIcon } from '@/shared/site-icons/useSiteIcon'
import type { DesktopItem } from '@/domain/desktop'
import { StudioIcon } from '@/shared/icons'

const props = defineProps<{ item: DesktopItem; faviconBaseUrl: string; compact?: boolean }>()
const { icon, imageSrc, onImageError } = useSiteIcon(
  () => props.item,
  () => props.faviconBaseUrl,
)
</script>

<template>
  <span
    class="folder-preview-cell flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-[3px] bg-white/[0.04] leading-none"
    :class="{ 'folder-preview-cell--compact': compact }"
  >
    <img
      v-if="imageSrc"
      :src="imageSrc"
      alt=""
      class="size-full object-contain"
      loading="lazy"
      decoding="async"
      draggable="false"
      @error="onImageError"
    />
    <StudioIcon
      v-else-if="icon.kind === 'icon'"
      :name="icon.icon ?? 'app-default'"
      :size="compact ? '76%' : '100%'"
    />
    <span v-else-if="icon.kind === 'glyph'" class="folder-preview-glyph">{{ icon.text }}</span>
    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" class="size-[70%] text-white/50">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71m2.25 5.82a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  </span>
</template>

<style scoped>
.folder-preview-cell {
  container-type: size;
}

.folder-preview-cell--compact {
  border-radius: 9px;
  background: rgb(255 255 255 / 5%);
}

.folder-preview-cell--compact > img {
  width: 76%;
  height: 76%;
  border-radius: 4px;
}

.folder-preview-glyph {
  font-size: clamp(8px, 50cqmin, 28px);
}
</style>
