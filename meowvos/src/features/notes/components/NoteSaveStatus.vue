<script setup lang="ts">
import type { Note } from '@/domain/note';
import { computed, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { useNotesStore } from '../store';

const props = defineProps<{ id: string; t: Translate }>();
const notes = useNotesStore();
const status = computed(() => notes.statuses[props.id]);
const saved = ref<Note>();
const busy = ref(false);
watch(
  [status, () => props.id],
  async ([state, id], _, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    saved.value = undefined;
    if (state === 'conflict') {
      const note = await notes.savedVersion(id).catch(() => undefined);
      if (current) saved.value = note;
    }
  },
  { immediate: true },
);
function summary(note?: Note) {
  return note
    ? new Date(note.updatedAt).toLocaleString() +
        ' · ' +
        note.content.replace(/attachment:[\da-f-]+/g, '…').slice(0, 32)
    : '';
}
function retry() {
  void notes.save(props.id).catch(() => undefined);
}
function resolve(keep: boolean | 'both') {
  if (busy.value) return;
  busy.value = true;
  void notes
    .resolveConflict(props.id, keep)
    .catch(() => {
      showToast(props.t('notes.saveFailed'), { kind: 'error' });
    })
    .finally(() => {
      busy.value = false;
    });
}
</script>

<template>
  <div v-if="status === 'failed' || status === 'conflict'" class="note-feedback" role="status">
    <span>{{ t(status === 'conflict' ? 'notes.conflict' : 'notes.saveFailed') }}</span>
    <template v-if="status === 'conflict'">
      <details v-if="saved" class="max-w-full break-all">
        <summary>{{ t('notes.compare') }}</summary>
        <p>{{ t('notes.draft') }} · {{ summary(notes.find(id)) }}</p>
        <p>{{ t('notes.saved') }} · {{ summary(saved) }}</p>
      </details>
      <button type="button" class="meowv-os-control-glow" :disabled="busy" @click="resolve('both')">
        {{ t('notes.keepBoth') }}
      </button>
      <button type="button" class="meowv-os-control-glow" :disabled="busy" @click="resolve(true)">
        {{ t('notes.keepDraft') }}
      </button>
      <button type="button" class="meowv-os-control-glow" :disabled="busy" @click="resolve(false)">
        {{ t('notes.useRemote') }}
      </button>
    </template>
    <button v-else type="button" class="meowv-os-control-glow" @click="retry">
      {{ t('notes.retry') }}
    </button>
  </div>
</template>
