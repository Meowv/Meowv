import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useNotesStore } from './store';

function stubIndexedDb(): string[] {
  const deleted: string[] = [];
  vi.stubGlobal('indexedDB', {
    deleteDatabase(name: string) {
      deleted.push(name);
      const request = {
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onblocked: null as (() => void) | null,
      };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  });
  return deleted;
}

beforeEach(() => setActivePinia(createPinia()));

afterEach(() => vi.unstubAllGlobals());

it('deletes the notes database of an account that was never opened', async () => {
  const deleted = stubIndexedDb();
  const notes = useNotesStore();

  await notes.eraseScope('meowv-os-desktop-notes:account-a');

  expect(deleted).toEqual(['meowv-os-desktop-notes:account-a']);
});

it('surfaces a blocked deletion so the caller can ask for a retry', async () => {
  vi.stubGlobal('indexedDB', {
    deleteDatabase() {
      const request = {
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onblocked: null as (() => void) | null,
      };
      queueMicrotask(() => request.onblocked?.());
      return request;
    },
  });
  const notes = useNotesStore();

  await expect(notes.eraseScope('meowv-os-desktop-notes:account-b')).rejects.toThrow('其他标签页');
});
