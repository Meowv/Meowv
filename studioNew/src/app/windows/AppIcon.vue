<script setup lang="ts">
import type { IconName } from '@/shared/icons/types'
import { StudioIcon } from '@/shared/icons'

/**
 * Dock / Stage / 桌面磁贴统一入口。外观由 `IconTile` 提供（拟物渐变 + 高光 + 内阴影），
 * 尺寸跟随 CSS 变量 `--app-icon-size`，与旧实现保持同一布局契约。
 */
defineProps<{ icon: IconName }>()
</script>

<template>
  <span aria-hidden="true" class="studio-app-icon">
    <StudioIcon :name="icon" size="100%" />
  </span>
</template>

<style scoped>
.studio-app-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: var(--app-icon-size, 48px);
  height: var(--app-icon-size, 48px);
  user-select: none;
}
.studio-app-icon :deep(svg) {
  width: 100%;
  height: 100%;
}
</style>
