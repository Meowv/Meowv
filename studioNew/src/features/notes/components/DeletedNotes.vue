<script setup lang="ts">
import type { Note } from '@/domain/note'
import { noteSummary } from '@/domain/note'
import type { Translate } from '@/i18n'
import NoteSaveStatus from './NoteSaveStatus.vue'
import { paperStyle } from '../runtime/colors'

defineProps<{ notes: readonly Note[]; t: Translate }>()
const emit = defineEmits<{ restore: [id: string]; purge: [id?: string] }>()
</script>

<template>
  <div class="note-trash">
    <div class="note-trash-toolbar">
      <p>{{ t('notes.trashHint') }}</p>
      <button v-if="notes.length" type="button" class="note-action-button" @click="emit('purge')">
        {{ t('notes.purgeAll') }}
      </button>
    </div>
    <div v-if="!notes.length" class="notes-empty">{{ t('notes.trashEmpty') }}</div>
    <ul v-else class="note-trash-list">
      <li v-for="note in notes" :key="note.id" :data-note-card="note.id">
        <span class="note-color-swatch" :style="paperStyle(note.color)" />
        <div class="note-trash-title">
          <span>{{ noteSummary(note.content).title || t('notes.emptyTitle') }}</span>
          <NoteSaveStatus :id="note.id" :t="t" />
        </div>
        <button type="button" class="note-action-button" @click="emit('restore', note.id)">
          {{ t('notes.restore') }}
        </button>
        <button type="button" class="note-action-button" @click="emit('purge', note.id)">
          {{ t('notes.purge') }}
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.note-trash {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.note-trash-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  padding: 10px 16px;
}
.note-trash-list {
  overflow: auto;
  padding: 0 12px 12px;
}
.note-trash-list li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 5px;
  border-bottom: 1px solid var(--studio-divider);
}
.note-trash-title {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
