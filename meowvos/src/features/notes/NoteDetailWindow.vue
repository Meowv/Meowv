<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue';
import type { FeatureWindowContext } from '@/contracts/windows';
import NoteBody from './components/NoteBody.vue';
import { createNoteWindow, useNewNoteCommand } from './feature';
import { paperStyle } from './runtime/colors';
import { detailEditing } from './runtime/detailEditing';
import { useNotesStore } from './store';
import './notes.css';

const props = defineProps<{ context: FeatureWindowContext }>();
const notes = useNotesStore();
useNewNoteCommand(() => props.context);
const id = computed(() => props.context.payloadId ?? '');
const note = computed(() => notes.find(id.value));
const paper = computed(() => {
  const current = note.value;
  return paperStyle(
    current?.color ?? 'yellow',
    current ? (notes.canvas.get(current.id)?.opacity ?? 1) : 1,
  );
});
const editing = computed(() => detailEditing.get(props.context.id) ?? false);
const t = (key: string) => props.context.t(key);
function edit(value: boolean) {
  detailEditing.set(props.context.id, value);
}
function shortcut(event: KeyboardEvent) {
  if (
    event.isComposing ||
    event.defaultPrevented ||
    event.altKey ||
    !(event.ctrlKey || event.metaKey)
  )
    return;
  if (
    !props.context.visible ||
    !(event.target instanceof Element) ||
    event.target.closest<HTMLElement>('[data-window-id]')?.dataset.windowId !== props.context.id
  )
    return;
  const key = event.key.toLowerCase();
  if (key === 'n') {
    event.preventDefault();
    void createNoteWindow(props.context);
  }
}
watch(
  () => props.context.visible,
  (visible) => {
    if (!visible) void notes.save(id.value).catch(() => undefined);
  },
);
onMounted(() => {
  if (!detailEditing.has(props.context.id)) detailEditing.set(props.context.id, true);
  void notes.init();
  document.addEventListener('keydown', shortcut);
});
onBeforeUnmount(() => {
  document.removeEventListener('keydown', shortcut);
  detailEditing.delete(props.context.id);
  void notes.save(id.value).catch(() => undefined);
});
</script>

<template>
  <section class="note-detail note-paper" :style="paper" tabindex="-1" data-no-stage>
    <NoteBody
      v-if="note && !note.deletedAt"
      :note="note"
      :editing="editing"
      :t="context.t"
      hide-title
      @edit="edit(true)"
      @preview="edit(false)"
    />
    <div v-else class="notes-empty">
      <p>
        {{
          t(
            notes.failed
              ? 'notes.loadFailed'
              : note?.deletedAt
                ? 'notes.deleted'
                : notes.ready
                  ? 'notes.missing'
                  : 'widget.cardLoading',
          )
        }}
      </p>
      <button
        v-if="notes.failed"
        type="button"
        class="note-action-button meowv-os-control-glow"
        @click="notes.init()"
      >
        {{ t('notes.retry') }}
      </button>
      <button
        v-if="note?.deletedAt"
        type="button"
        class="note-action-button meowv-os-control-glow"
        @click="notes.markDeleted(note.id, false)"
      >
        {{ t('notes.restore') }}
      </button>
    </div>
  </section>
</template>
