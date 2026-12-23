<script setup lang="ts">
import { defaultT as t } from '@/i18n';
</script>
<template>
  <div class="preview-tools" role="group" :aria-label="t('preview.tools')"><slot /></div>
</template>
<style scoped>
.preview-tools {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex-wrap: wrap;
  flex: none;
  padding: 6px 8px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  border-bottom: 1px solid var(--meowv-os-divider);
  background: var(--surface);
}
.preview-tools :slotted(button),
.preview-tools :slotted(select) {
  min-height: 30px;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 13px;
  background: var(--meowv-os-hover);
  color: var(--text);
}
.preview-tools :slotted(button[aria-pressed='true']) {
  background: var(--meowv-os-selected);
  border-color: var(--meowv-os-accent);
}
.preview-tools :slotted(button:disabled) {
  opacity: 0.45;
}
@media (pointer: coarse) {
  .preview-tools :slotted(button),
  .preview-tools :slotted(select) {
    min-height: 44px;
  }
}
</style>
