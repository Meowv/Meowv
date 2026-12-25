<script setup lang="ts">
import { isPopupEscape } from '@/shared/windows/popupFocus';
import { ref } from 'vue';
import { defaultT as t } from '@/i18n';
const expanded = ref(false);
const trigger = ref<HTMLButtonElement>();
function collapse() {
  expanded.value = false;
}
defineExpose({ collapse });
function escape(event: KeyboardEvent) {
  if (!expanded.value || !trigger.value?.getClientRects().length || !isPopupEscape(event)) return;
  event.preventDefault();
  event.stopPropagation();
  collapse();
  trigger.value?.focus();
}
</script>
<template>
  <div class="preview-tools" @keydown.esc="escape" role="group" :aria-label="t('preview.tools')">
    <slot />
    <template v-if="$slots.more">
      <button class="more" ref="trigger" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ t('preview.more') }}
      </button>
      <div class="secondary" :class="{ expanded }"><slot name="more" /></div>
    </template>
  </div>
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
  font-size: var(--text-control-size);
  font-variant-numeric: tabular-nums;
  border-bottom: 1px solid var(--meowv-os-divider);
  background: var(--surface);
}
.preview-tools :slotted(button),
.preview-tools :slotted(select) {
  min-height: 30px;
  padding: 4px 10px;
  border-radius: var(--radius-control);
  font-size: var(--text-control-size);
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
.more {
  display: none;
}
.secondary {
  display: contents;
}
@container (max-width:850px) {
  .preview-tools {
    justify-content: safe center;
    flex-wrap: nowrap;
    overflow: auto;
    max-width: 100%;
    white-space: nowrap;
  }
  .preview-tools :slotted(*) {
    flex-shrink: 0;
  }
  .more {
    display: block;
    position: sticky;
    right: 0;
    background: var(--surface);
    color: var(--meowv-os-accent);
    padding: 6px 10px;
    border-radius: var(--radius-control);
  }
  .secondary {
    display: none;
  }
  .preview-tools:has(.expanded) {
    flex-wrap: wrap;
    max-height: 35cqh;
  }
  .secondary.expanded {
    display: flex;
    flex-basis: 100%;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex-wrap: wrap;
  }
}
</style>
