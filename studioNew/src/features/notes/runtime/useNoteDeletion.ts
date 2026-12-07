import { inject } from 'vue';
import { ITEM_DISSOLVE } from '@/shared/composables/useItemDissolve';
import { useNotesStore } from '../store';

export function useNoteDeletion() {
  const notes = useNotesStore();
  const dissolve = inject(ITEM_DISSOLVE, null);

  return async function deleteNote(id: string, source?: HTMLElement | null) {
    const note = notes.find(id);
    if (!note || note.deletedAt) return false;
    const snapshot = dissolve?.capture(source);
    await notes.markDeleted(id, true);
    if (!notes.find(id)?.deletedAt) return false;
    dissolve?.playCaptured(`notes:delete:${id}`, snapshot);
    return true;
  };
}
