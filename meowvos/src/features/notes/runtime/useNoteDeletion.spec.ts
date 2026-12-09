import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { expect, it, vi } from 'vitest';
import type { Note } from '@/domain/note';
import { ITEM_DISSOLVE } from '@/shared/composables/useItemDissolve';
import { useNotesStore } from '../store';
import { useNoteDeletion } from './useNoteDeletion';

it.each([true, false])(
  'waits for persistence before playing a deletion effect (saved: %s)',
  async (saved) => {
    const pinia = createPinia();
    const notes = useNotesStore(pinia);
    const note: Note = {
      id: 'note',
      content: '',
      color: 'yellow',
      createdAt: 1,
      updatedAt: 1,
      lastEditedAt: 1,
      revision: 1,
    };
    vi.spyOn(notes, 'find').mockReturnValue(note);
    let completeSave!: () => void;
    const failure = new Error('Unable to persist the note');
    vi.spyOn(notes, 'markDeleted').mockImplementation(() => {
      note.deletedAt = 2;
      return new Promise<void>((resolve, reject) => {
        completeSave = () => (saved ? resolve() : reject(failure));
      });
    });

    const snapshot = {};
    const capture = vi.fn(() => {
      expect(note.deletedAt).toBeUndefined();
      return snapshot;
    });
    const playCaptured = vi.fn();
    let deleteNote!: ReturnType<typeof useNoteDeletion>;
    const wrapper = mount(
      defineComponent({
        setup() {
          deleteNote = useNoteDeletion();
          return () => h('div');
        },
      }),
      { global: { plugins: [pinia], provide: { [ITEM_DISSOLVE]: { capture, playCaptured } } } },
    );

    try {
      const deletion = deleteNote(note.id, wrapper.element as HTMLElement);
      expect(capture).toHaveBeenCalledWith(wrapper.element);
      expect(playCaptured).not.toHaveBeenCalled();
      completeSave();
      if (saved) {
        await expect(deletion).resolves.toBe(true);
        expect(playCaptured).toHaveBeenCalledExactlyOnceWith('notes:delete:note', snapshot);
      } else {
        await expect(deletion).rejects.toBe(failure);
        expect(playCaptured).not.toHaveBeenCalled();
      }
    } finally {
      wrapper.unmount();
    }
  },
);
