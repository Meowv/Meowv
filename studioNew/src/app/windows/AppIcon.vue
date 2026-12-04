<script setup lang="ts">
import { AppIcon as StudioAppIcon, type AppIconName, type UiIconName } from '@/shared/icons'

defineProps<{ icon: AppIconName | UiIconName }>()
</script>

<template>
  <span aria-hidden="true" class="studio-app-icon">
    <StudioAppIcon :name="icon" size="100%" />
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
</style>
