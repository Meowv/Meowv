<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { noteSummary, noteText } from '@/domain/note';
import type { Translate } from '@/i18n';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import { paperStyle } from '../runtime/colors';
import { useNotesStore } from '../store';

const props = defineProps<{
  t: Translate;
  title: string;
  allowNew?: boolean;
}>();
const emit = defineEmits<{ choose: [id: string]; new: []; close: [] }>();
const notes = useNotesStore();
const query = ref('');
const matching = computed(() => {
  const value = query.value.trim().toLocaleLowerCase();
  return notes.recent.filter((note) => noteText(note.content).toLocaleLowerCase().includes(value));
});
onMounted(() => void notes.init());
</script>

<template>
  <section class="note-selector">
    <DesktopSearch v-model="query" :label="props.title" :clear-label="t('common.clearSearch')" />
    <div v-reveal-scrollbar class="note-selector-items desktop-app-scroll">
      <button
        v-for="note in matching"
        :key="note.id"
        type="button"
        class="meowv-os-control-glow"
        @click="emit('choose', note.id)"
      >
        <span class="note-choice-color" :style="paperStyle(note.color)" />
        <span>{{ noteSummary(note.content).title || t('notes.emptyTitle') }}</span>
      </button>
      <p v-if="!matching.length" role="status">
        {{
          t(
            notes.failed
              ? 'notes.loadFailed'
              : !notes.ready
                ? 'widget.cardLoading'
                : query
                  ? 'notes.noResults'
                  : 'notes.noNotes',
          )
        }}
      </p>
      <button v-if="notes.failed" type="button" class="meowv-os-control-glow" @click="notes.init()">
        {{ t('notes.retry') }}
      </button>
    </div>
    <div class="note-selector-actions">
      <button
        v-if="allowNew"
        type="button"
        class="meowv-os-control-glow"
        :disabled="!notes.ready"
        @click="emit('new')"
      >
        {{ t('notes.new') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.note-selector {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  height: 100%;
  min-height: 0;
}
.note-selector-items {
  display: flex;
  flex: 1;
  flex-direction: column;
  overflow: hidden auto;
  gap: 2px;
}
.note-selector-items button {
  display: flex;
  align-items: center;
  gap: 9px;
  text-align: start;
  padding: 6px 8px;
  border-radius: 7px;
  overflow-wrap: anywhere;
}
.note-selector-items p {
  padding: 8px;
  color: var(--text-secondary);
}
.note-selector-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.note-selector-actions button {
  padding: 5px 10px;
  border-radius: 7px;
  background-color: var(--meowv-os-raised);
}
.note-choice-color {
  width: 14px;
  height: 14px;
  flex: none;
  border-radius: 4px;
  background: var(--note-background);
}
.note-selector-items button:hover,
.note-selector-actions button:hover {
  background-color: var(--meowv-os-hover);
}
</style>
