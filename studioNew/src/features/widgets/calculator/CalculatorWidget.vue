<script setup lang="ts">
import type { WidgetCardProps } from '../contract'
import { AppIcon } from '@/shared/icons'
defineProps<WidgetCardProps>()
const emit = defineEmits<{ 'open-detail': [] }>()
</script>

<template>
  <button
    type="button"
    class="calculator-widget"
    :class="{ 'calculator-widget--mini': size === 'mini' }"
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
.calculator-widget--mini {
  flex-direction: column;
  gap: 1px;
  padding: 0;
  --calculator-icon-size: clamp(34px, 66cqh, 56px);
}
.calculator-widget--mini .calculator-widget-label {
  font-size: 11px;
  line-height: 14px;
  color: var(--shortcut-label, var(--studio-on-image));
  text-shadow: var(--shortcut-label-shadow, 0 1px 2px rgb(0 0 0 / 94%), 0 2px 5px rgb(0 0 0 / 80%));
}
</style>
