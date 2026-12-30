<script setup lang="ts">
import type { WidgetCardProps } from '../contract';
import { AppIcon } from '@/shared/icons';
defineProps<WidgetCardProps>();
const emit = defineEmits<{ 'open-detail': [] }>();
</script>

<template>
  <button
    type="button"
    class="calculator-widget"
    :aria-label="t('widget.calculator')"
    @click.stop="emit('open-detail')"
  >
    <AppIcon name="calculator" size="var(--calculator-icon-size)" />
    <span class="calculator-widget-label">{{ t('widget.calculator') }}</span>
  </button>
</template>

<style scoped>
.calculator-widget {
  --calculator-icon-size: clamp(44px, 72cqh, 54px);
  display: flex;
  width: 100%;
  height: 100%;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding-inline: 10px;
  container-type: size;
}
.calculator-widget-label {
  min-width: 0;
  font-size: clamp(14px, 11cqw, 18px);
  font-weight: 600;
  white-space: nowrap;
}
</style>
