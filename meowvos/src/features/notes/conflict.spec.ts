import { createPinia, setActivePinia } from 'pinia';
import { expect, it, vi } from 'vitest';
import { useNotesStore } from './store';
import { NoteConflict } from './services/repository';
const repo = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), merge: vi.fn() }));
vi.mock('./services/repository', () => ({
  createNotesRepository: () => repo,
  NoteConflict: class extends Error {},
}));
it('retains conflicted drafts when loading fails and can keep both versions', async () => {
  setActivePinia(createPinia());
  const notes = useNotesStore();
  const remote = {
    id: 'a',
    content: '原文',
    revision: 1,
    color: 'yellow',
    createdAt: 1,
    updatedAt: 1,
    lastEditedAt: 1,
  };
  repo.load.mockImplementation(async () => ({
    notes: [{ ...remote }],
    canvas: [],
    attachments: [],
  }));
  notes.bindScope('test');
  await notes.init();
  notes.updateContent('a', '草稿');
  repo.save.mockRejectedValueOnce(new NoteConflict());
  await expect(notes.save('a')).rejects.toBeInstanceOf(NoteConflict);
  remote.revision++;
  remote.content = '外部修改';
  repo.load.mockRejectedValueOnce(new Error('offline'));
  await expect(notes.resolveConflict('a', false)).rejects.toThrow('offline');
  expect(notes.find('a')?.content).toBe('草稿');
  expect(notes.statuses.a).toBe('conflict');
  await notes.resolveConflict('a', 'both');
  expect(notes.live.map((n) => n.content)).toEqual(['外部修改', '草稿']);
  expect(notes.statuses.a).toBeUndefined();
  notes.$dispose();
});
