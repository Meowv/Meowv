<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue';
import type { FeatureWindowContext } from '@/contracts/windows';
import { makeCanvasState, type NoteCanvasState } from '@/domain/note';
import { showToast } from '@/shared/composables/useToast';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import NoteCard from './components/NoteCard.vue';
import { createNoteWindow, openNoteWindow, useNewNoteCommand } from './feature';
import { useNoteDeletion } from './runtime/useNoteDeletion';
import { useNotesStore } from './store';
import './notes.css';

const props = defineProps<{ context: FeatureWindowContext }>();
const notes = useNotesStore();
useNewNoteCommand(() => props.context);
const deleteNote = useNoteDeletion();
const t = (key: string) => props.context.t(key);

const items = computed(() =>
  notes.recent.map((note, index) => ({
    note,
    state: notes.canvas.get(note.id) ?? makeCanvasState(note.id, index),
  })),
);

function fail(key = 'notes.saveFailed') {
  showToast(t(key), { kind: 'error' });
}
function handle(operation: Promise<unknown>) {
  void operation.catch(() => fail());
}
function setState(state: NoteCanvasState) {
  handle(notes.setCanvas([state]));
}

watch(
  () => props.context.visible,
  (visible) => {
    if (!visible) void notes.flush();
  },
);

function keydown(event: KeyboardEvent) {
  if (
    event.isComposing ||
    event.defaultPrevented ||
    event.altKey ||
    !(event.ctrlKey || event.metaKey) ||
    event.key.toLowerCase() !== 'n' ||
    !props.context.visible ||
    !(event.target instanceof Element) ||
    event.target.closest<HTMLElement>('[data-window-id]')?.dataset.windowId !== props.context.id
  )
    return;
  event.preventDefault();
  void createNoteWindow(props.context);
}
onMounted(() => {
  void notes.init();
  document.addEventListener('keydown', keydown);
});
onBeforeUnmount(() => {
  notes.editing = '';
  void notes.flush();
  document.removeEventListener('keydown', keydown);
});
</script>

<template>
  <section class="notes-app" data-notes-app data-no-stage>
    <div v-if="notes.failed || !notes.ready" class="notes-empty">
      <p role="status">{{ t(notes.failed ? 'notes.loadFailed' : 'widget.cardLoading') }}</p>
      <button
        v-if="notes.failed"
        type="button"
        class="note-action-button meowv-os-control-glow"
        @click="notes.init()"
      >
        {{ t('notes.retry') }}
      </button>
    </div>
    <div v-else-if="!items.length" class="notes-empty">
      <h2>{{ t('notes.noNotes') }}</h2>
      <p>{{ t('notes.noNotesHint') }}</p>
      <button
        type="button"
        class="note-action-button meowv-os-control-glow"
        @click="createNoteWindow(context)"
      >
        {{ t('notes.new') }}
      </button>
    </div>
    <div v-else v-reveal-scrollbar class="notes-board desktop-app-scroll">
      <div class="notes-board-surface">
        <NoteCard
          v-for="{ note, state } in items"
          :key="note.id"
          :note="note"
          :state="state"
          :t="context.t"
          :editing="notes.editing === note.id"
          @change="setState"
          @edit="notes.editing = note.id"
          @preview="notes.editing = ''"
          @open="openNoteWindow(context.windows, note.id)"
          @add="context.addNoteWidget?.(note.id)"
          @delete="handle(deleteNote(note.id, $event))"
          @color="handle(notes.updateColor(note.id, $event))"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.notes-board {
  flex: 1;
  min-height: 0;
  overflow: hidden auto;
  position: relative;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
.notes-board-surface {
  column-width: 230px;
  column-gap: 14px;
  padding: 14px;
}
.notes-board-surface :deep(.note-card) {
  break-inside: avoid;
  width: 100%;
  margin: 0 0 14px;
}
</style>
