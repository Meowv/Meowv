<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { exploreFolderTitleAction } from './exploreTitleAction';

const state = exploreFolderTitleAction();
</script>

<template>
  <button
    v-if="state.visible"
    type="button"
    class="explore-folder-action"
    :disabled="state.disabled"
    :aria-label="state.label"
    :title="state.label"
    data-no-drag
    data-explore-folder-action
    @click.stop="state.open($event)"
  >
    <UiIcon :name="state.added ? 'confirm' : 'folder-add'" :size="15" />
    <span>{{ state.label }}</span>
  </button>
</template>

<style scoped>
.explore-folder-action {
  display: inline-flex;
  height: 28px;
  align-items: center;
  gap: 5px;
  padding: 0 8px;
  border: 0;
  border-radius: 7px;
  background-color: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--text-caption-size);
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    opacity 0.15s ease;
}
.explore-folder-action:not(:disabled):hover {
  background-color: var(--meowv-os-hover);
  color: var(--text);
}
.explore-folder-action:not(:disabled):active {
  background-color: var(--meowv-os-selected);
}
.explore-folder-action:disabled {
  cursor: default;
  opacity: 0.38;
}
@media (prefers-reduced-motion: reduce) {
  .explore-folder-action {
    transition: none;
  }
}
</style>
