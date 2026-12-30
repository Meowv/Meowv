<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import type { FeatureWindowContext } from '@/contracts/windows';
import { makeCanvasState, type NoteColor } from '@/domain/note';
import { showToast } from '@/shared/composables/useToast';
import type { MenuEntry } from '@/shared/ui/contextMenu';
import { useNoteDeletion } from '../runtime/useNoteDeletion';
import { useNotesStore } from '../store';
import NoteColorPicker from './NoteColorPicker.vue';
import NoteMenuButton from './NoteMenuButton.vue';
import NoteOpacityPicker from './NoteOpacityPicker.vue';

const props = defineProps<{ context: FeatureWindowContext }>();
const notes = useNotesStore();
const deleteNote = useNoteDeletion();
const controls = useTemplateRef('controls');
const note = computed(() => notes.find(props.context.payloadId ?? ''));
const canvas = computed(() => notes.canvas.get(props.context.payloadId ?? ''));
const t = (key: string) => props.context.t(key);
const actions = computed<MenuEntry[]>(() => [
  {
    id: 'add',
    label: props.context.addNoteWidgetLabel ?? t('notes.addToDesktop'),
    icon: 'widget-add',
  },
  { id: 'delete', label: t('notes.delete'), danger: true, icon: 'delete', divider: true },
]);
function setColor(color: NoteColor) {
  if (note.value) void notes.updateColor(note.value.id, color).catch(fail);
}
function setOpacity(opacity: number) {
  const id = note.value?.id;
  if (!id) return;
  const state =
    canvas.value ??
    makeCanvasState(
      id,
      notes.recent.findIndex((note) => note.id === id),
    );
  void notes.setCanvas([{ ...state, opacity }]).catch(fail);
}
function fail() {
  showToast(t('notes.saveFailed'), { kind: 'error' });
}
function run(action: string) {
  const id = note.value?.id;
  if (!id) return;
  switch (action) {
    case 'add':
      props.context.addNoteWidget?.(id);
      break;
    case 'delete':
      void deleteNote(id, controls.value?.closest<HTMLElement>('[data-window-frame]')).then(
        (deleted) => {
          if (deleted) props.context.windows.closeWindow(props.context.id);
        },
        fail,
      );
      break;
  }
}
</script>

<template>
  <div v-if="note && !note.deletedAt" ref="controls" class="note-paper-actions">
    <NoteColorPicker :t="context.t" :color="note.color" @select="setColor" />
    <NoteOpacityPicker
      :color="note.color"
      :opacity="canvas?.opacity ?? 1"
      :t="context.t"
      @change="setOpacity"
    />
    <NoteMenuButton :label="t('notes.more')" :entries="actions" @select="run" />
  </div>
</template>
