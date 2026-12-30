<script setup lang="ts">
import { computed, inject } from 'vue';
import { noteSummary, type Note } from '@/domain/note';
import type { Translate } from '@/i18n';
import { ITEM_DISSOLVE } from '@/shared/composables/useItemDissolve';
import { showToast } from '@/shared/composables/useToast';
import { useNotesStore } from '../store';
import NoteEditor from './NoteEditor.vue';
import NoteSaveStatus from './NoteSaveStatus.vue';
import NotePreview from './NotePreview.vue';

const props = defineProps<{ note: Note; editing: boolean; t: Translate; hideTitle?: boolean }>();
const emit = defineEmits<{ edit: []; preview: [] }>();
const notes = useNotesStore();
const dissolve = inject(ITEM_DISSOLVE, null);
const content = computed(() =>
  props.hideTitle ? noteSummary(props.note.content).body : props.note.content,
);
const attachments = computed(() => notes.attachmentsFor(props.note.id));
async function removeImage(id: string, image: HTMLElement | null) {
  const note = notes.find(props.note.id);
  if (!note || note.deletedAt) return;
  const source = note.content.replace(
    new RegExp(`!\\[[^\\]\\n]*\\]\\(attachment:${id}\\)`, 'g'),
    '',
  );
  if (source === note.content) return;
  const snapshot = dissolve?.capture(image);
  try {
    notes.updateContent(note.id, source);
    await notes.save(note.id);
    dissolve?.playCaptured(`notes:image:${note.id}:${id}`, snapshot);
  } catch {
    showToast(props.t('notes.saveFailed'), { kind: 'error' });
  }
}
function editOnClick() {
  if (window.getSelection()?.isCollapsed !== false) emit('edit');
}
</script>

<template>
  <NoteEditor v-if="editing" :key="note.id" :id="note.id" :t="t" @preview="emit('preview')" />
  <div v-else class="note-paper-content" @click="editOnClick">
    <button
      type="button"
      class="note-paper-content--button meowv-os-control-glow"
      data-note-edit
      :aria-label="content || note.content.trim() ? t('notes.edit') : t('notes.placeholder')"
      :class="{ 'sr-only focus:not-sr-only': content }"
      @click.stop="emit('edit')"
    >
      {{ content || note.content.trim() ? '' : t('notes.placeholder') }}
    </button>
    <NotePreview
      v-if="content"
      :content="content"
      :attachments="attachments"
      remove-images
      @remove-image="removeImage"
    />
  </div>
  <NoteSaveStatus :id="note.id" :t="t" />
</template>
