<script setup lang="ts">
import { AppIcon, BatteryIcon, SystemIcon, UiIcon } from '@/shared/icons';
import MenuBarWifiIcon from '@/shared/icons/MenuBarWifiIcon.vue';
import type { ControlDefinition } from './registry';
import type { ControlRuntime } from './runtime';

defineProps<{ definition: ControlDefinition; runtime: ControlRuntime; menuBar?: boolean }>();
</script>

<template>
  <MenuBarWifiIcon
    v-if="definition.id === 'network'"
    :offline="!runtime.context.device.network.online"
    class="control-glyph control-glyph-network"
  />
  <BatteryIcon
    v-else-if="definition.id === 'battery'"
    :level="runtime.context.device.battery?.level ?? 0"
    :charging="runtime.context.device.battery?.charging ?? false"
    :monochrome="menuBar"
    :show-percentage="menuBar && !!runtime.context.device.battery"
    class="control-glyph control-glyph-battery"
  />
  <SystemIcon
    v-else-if="!menuBar && definition.systemIcon"
    :name="definition.systemIcon"
    class="control-glyph"
  />
  <span v-else-if="!menuBar && definition.appIcon" class="control-glyph control-artwork">
    <AppIcon :name="definition.appIcon" size="100%" />
    <span v-if="definition.appIcon === 'wallpapers'" class="control-wallpaper-badge">
      <UiIcon :name="runtime.state(definition).icon ?? definition.icon" :size="10" />
    </span>
  </span>
  <UiIcon v-else :name="runtime.state(definition).icon ?? definition.icon" class="control-glyph" />
</template>
