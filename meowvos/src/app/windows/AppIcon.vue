<script setup lang="ts">
import { AppIcon as MeowvOSAppIcon, type AppIconName, type UiIconName } from '@/shared/icons';

defineProps<{ icon: AppIconName | UiIconName }>();
</script>

<template>
  <span aria-hidden="true" class="meowv-os-app-icon">
    <MeowvOSAppIcon :name="icon" size="100%" />
  </span>
</template>

<style scoped>
.meowv-os-app-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: var(--app-icon-size, 48px);
  height: var(--app-icon-size, 48px);
  user-select: none;
}
</style>
