<script setup lang="ts">
import { computed } from 'vue';
import type { FeatureWindowContext } from '@/contracts/windows';
import { showToast } from '@/shared/composables/useToast';
import { useWindowCommands } from '@/shared/windows/commands';
import { UiIcon } from '@/shared/icons';
import { createNoteWindow } from '../feature';
import { useNotesStore } from '../store';

const props = defineProps<{ context: FeatureWindowContext }>();
const notes = useNotesStore();
const t = (key: string) => props.context.t(key);
const allCollapsed = computed(
  () =>
    notes.recent.length > 0 &&
    notes.recent.every((note) => notes.canvas.get(note.id)?.collapsed ?? false),
);
const toggleLabel = computed(() =>
  allCollapsed.value ? t('notes.expandAll') : t('notes.collapseAll'),
);

const canToggle = computed(() => notes.ready && !notes.failed && notes.recent.length > 0);
useWindowCommands(() => [
  {
    id: 'view.toggle-all',
    section: 'view',
    label: toggleLabel.value,
    icon: allCollapsed.value ? 'chevron-down' : 'chevron-up',
    enabled: canToggle.value,
    invoke: toggleAll,
  },
]);

function fail() {
  showToast(t('notes.saveFailed'), { kind: 'error' });
}

async function toggleAll() {
  const collapsed = !allCollapsed.value;
  if (collapsed) notes.editing = '';
  try {
    await notes.setCanvas(
      notes.live.flatMap((note) => {
        const state = notes.canvas.get(note.id);
        return state ? [{ ...state, collapsed }] : [];
      }),
    );
  } catch {
    fail();
  }
}
</script>

<template>
  <div class="notes-title-actions" data-no-drag>
    <button
      type="button"
      class="notes-title-action meowv-os-control-glow"
      data-notes-toggle-all
      :aria-label="toggleLabel"
      :title="toggleLabel"
      :disabled="!canToggle"
      @pointerdown.stop
      @click.stop="toggleAll"
    >
      <UiIcon :name="allCollapsed ? 'chevron-down' : 'chevron-up'" :size="15" />
      <span>{{ toggleLabel }}</span>
    </button>
    <button
      type="button"
      class="notes-title-action meowv-os-control-glow"
      data-notes-create
      :aria-label="t('notes.new')"
      :title="t('notes.new')"
      :disabled="!notes.ready || notes.failed"
      @pointerdown.stop
      @click.stop="createNoteWindow(context)"
    >
      <UiIcon name="add" :size="15" />
      <span>{{ t('notes.new') }}</span>
    </button>
  </div>
</template>

<style scoped>
.notes-title-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.notes-title-action {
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
.notes-title-action:not(:disabled):hover {
  background-color: var(--meowv-os-hover);
  color: var(--text);
}
.notes-title-action:not(:disabled):active {
  background-color: var(--meowv-os-selected);
}
.notes-title-action:disabled {
  cursor: default;
  opacity: 0.38;
}
</style>
