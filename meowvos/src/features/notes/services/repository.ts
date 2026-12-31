import { defaultT } from '@/i18n';
import {
  noteAttachmentIds,
  type Note,
  type NoteAttachment,
  type NoteCanvasState,
  type NotesPreferences,
} from '@/domain/note';

const stores = ['notes', 'attachments', 'canvas', 'preferences'] as const;
type Store = (typeof stores)[number];

export class NoteConflict extends Error {}

export interface NotesSnapshot {
  notes: Note[];
  attachments: NoteAttachment[];
  canvas: NoteCanvasState[];
  preferences?: NotesPreferences;
}

function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function createNotesRepository(name: string) {
  let opening: Promise<IDBDatabase> | undefined;

  function database(): Promise<IDBDatabase> {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('notes', { keyPath: 'id' });
        db.createObjectStore('canvas', { keyPath: 'noteId' });
        db.createObjectStore('attachments', { keyPath: 'id' }).createIndex('noteId', 'noteId');
        db.createObjectStore('preferences');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        resolve(db);
      };
    }).catch((error) => {
      opening = undefined;
      throw error;
    });
    return opening;
  }

  async function transaction<T>(
    mode: IDBTransactionMode,
    names: readonly Store[],
    run: (get: (name: Store) => IDBObjectStore) => Promise<T> | T,
  ): Promise<T> {
    const db = await database();
    const tx = db.transaction([...names], mode);
    const finished = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error(defaultT('notes.transactionAborted')));
    });
    try {
      const [result] = await Promise.all([run((key) => tx.objectStore(key)), finished]);
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* Already finished. */
      }
      await finished.catch(() => undefined);
      throw error;
    }
  }

  return {
    load: () =>
      transaction('readonly', stores, async (get) => {
        const [notes, attachments, canvas, preferences] = await Promise.all([
          read<Note[]>(get('notes').getAll()),
          read<NoteAttachment[]>(get('attachments').getAll()),
          read<NoteCanvasState[]>(get('canvas').getAll()),
          read<NotesPreferences | undefined>(get('preferences').get('settings')),
        ]);
        return { notes, attachments, canvas, preferences };
      }),
    create: (note: Note, canvas: NoteCanvasState) =>
      transaction('readwrite', ['notes', 'canvas'], (get) => {
        get('notes').add(note);
        get('canvas').add(canvas);
      }),
    discardEmpty: (id: string) =>
      transaction('readwrite', ['notes', 'canvas'], async (get) => {
        const note = await read<Note | undefined>(get('notes').get(id));
        if (note?.revision !== 1 || note.content) return;
        get('canvas').delete(id);
        get('notes').delete(id);
      }),
    save: (note: Note, expected: number, attachments: readonly NoteAttachment[]) =>
      transaction('readwrite', ['notes', 'attachments'], async (get) => {
        const current = await read<Note | undefined>(get('notes').get(note.id));
        if (current?.revision !== expected) throw new NoteConflict();
        const referenced = noteAttachmentIds(note.content);
        const files = get('attachments');
        if (current.content !== note.content) {
          const keys = await read(files.index('noteId').getAllKeys(note.id));
          keys.forEach((key) => {
            if (typeof key === 'string' && !referenced.has(key)) files.delete(key);
          });
        }
        get('notes').put(note);
        attachments.forEach((attachment) => {
          if (referenced.has(attachment.id)) files.add(attachment);
        });
      }),
    layout: (states: readonly NoteCanvasState[]) =>
      transaction('readwrite', ['notes', 'canvas'], async (get) => {
        const keys = await read(get('notes').getAllKeys());
        const ids = new Set(keys);
        states.forEach((state) => {
          if (ids.has(state.noteId)) get('canvas').put(state);
        });
      }),
    preferences: (value: NotesPreferences) =>
      transaction('readwrite', ['preferences'], (get) => {
        get('preferences').put(value, 'settings');
      }),
    purge: (ids: readonly string[], deletedThrough: number) =>
      transaction('readwrite', ['notes', 'attachments', 'canvas'], async (get) => {
        const notes = get('notes');
        const attachments = get('attachments');
        await Promise.all(
          ids.map(async (id) => {
            const note = await read<Note | undefined>(notes.get(id));
            if (note?.deletedAt === undefined || note.deletedAt > deletedThrough) return;
            const keys = await read(attachments.index('noteId').getAllKeys(id));
            keys.forEach((key) => attachments.delete(key));
            get('canvas').delete(id);
            notes.delete(id);
          }),
        );
      }),
    merge: (data: NotesSnapshot) =>
      transaction('readwrite', stores, (get) => {
        data.notes.forEach((note) => get('notes').add(note));
        data.canvas.forEach((state) => get('canvas').add(state));
        data.attachments.forEach((attachment) => get('attachments').add(attachment));
        if (data.preferences) get('preferences').put(data.preferences, 'settings');
      }),
    /** 只关闭连接，保留数据；切换账号时释放内存占用。 */
    close: async () => {
      const pending = opening;
      opening = undefined;
      if (!pending) return;
      const db = await pending.catch(() => undefined);
      db?.close();
    },
    /** 关闭并删除整个账户的便笺数据库；账户删除时使用。 */
    destroy: async () => {
      const pending = opening;
      opening = undefined;
      if (pending) (await pending.catch(() => undefined))?.close();
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () =>
          reject(request.error ?? new Error(defaultT('notes.couldntDeleteTheNotesDatabase')));
        request.onblocked = () => reject(new Error(defaultT('notes.databaseBusy')));
      });
    },
  };
}
