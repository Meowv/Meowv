import { defaultT } from '@/i18n';
import { computed, onScopeDispose, shallowReactive, shallowRef } from 'vue';
import { defineStore } from 'pinia';
import {
  DEFAULT_NOTES_PREFERENCES,
  NOTE_LIMITS,
  makeCanvasState,
  noteAttachmentIds,
  type Note,
  type NoteAttachment,
  type NoteCanvasState,
  type NoteColor,
  type NotesPreferences,
} from '@/domain/note';
import { createNotesRepository, NoteConflict, type NotesSnapshot } from './services/repository';

type SaveStatus = 'saving' | 'failed' | 'conflict';
interface Draft {
  note: Note;
  expected: number;
  attachments: NoteAttachment[];
  timer?: ReturnType<typeof setTimeout>;
}

function makeSession(name: string) {
  return shallowReactive({
    name,
    repository: createNotesRepository(name),
    snapshot: { notes: [], canvas: [], attachments: [] } as NotesSnapshot,
    ready: false,
    failed: false,
    loading: undefined as Promise<void> | undefined,
    queue: Promise.resolve(),
    drafts: new Map<string, Draft>(),
    statuses: {} as Record<string, SaveStatus | undefined>,
  });
}
type Session = ReturnType<typeof makeSession>;

export const useNotesStore = defineStore('notes', () => {
  const sessions = new Map<string, Session>();
  const active = shallowRef<Session | null>(null);
  const notes = computed(() => active.value?.snapshot.notes ?? []);
  const live = computed(() => notes.value.filter((note) => !note.deletedAt));
  const recent = computed(() => [...live.value].sort((a, b) => b.lastEditedAt - a.lastEditedAt));
  const trash = computed(() =>
    notes.value.filter((note) => note.deletedAt).sort((a, b) => b.deletedAt! - a.deletedAt!),
  );
  const canvas = computed(
    () => new Map(active.value?.snapshot.canvas.map((state) => [state.noteId, state])),
  );
  const preferences = computed(
    () => active.value?.snapshot.preferences ?? DEFAULT_NOTES_PREFERENCES,
  );
  const statuses = computed(() => active.value?.statuses ?? {});
  const ready = computed(() => active.value?.ready ?? false);
  const failed = computed(() => active.value?.failed ?? false);
  const editing = shallowRef('');
  let channel: BroadcastChannel | undefined;

  function bindScope(name: string | null) {
    const previous = active.value;
    if (previous && previous.name !== name) void release(previous);
    if (!name) {
      active.value = null;
      editing.value = '';
      return;
    }
    const next = sessions.get(name) ?? makeSession(name);
    sessions.set(name, next);
    active.value = next;
    if (next !== previous) {
      editing.value = '';
      if (next.ready)
        void schedule(next, () => reload(next)).catch(() => {
          next.failed = true;
        });
    }
  }

  /** 保存后释放会话对象并关闭数据库连接，避免多账户长期占用内存。 */
  function release(session: Session): Promise<void> {
    // 先同步移除，避免切回同一账户时复用一个正在关闭的会话。
    sessions.delete(session.name);
    if (active.value === session) active.value = null;
    return flushSession(session)
      .catch(() => undefined)
      .then(() => session.repository.close().catch(() => undefined));
  }

  /** 删除某个账户的便笺数据：未加载的账户直接删库，已加载的先保存再删。 */
  async function eraseScope(name: string) {
    const session = sessions.get(name);
    if (!session) {
      await createNotesRepository(name).destroy();
      return;
    }
    sessions.delete(name);
    if (active.value === session) active.value = null;
    await flushSession(session).catch(() => undefined);
    await session.repository.destroy();
  }

  function schedule<T>(session: Session, work: () => Promise<T>): Promise<T> {
    const next = session.queue.then(work);
    session.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function publish(session: Session) {
    channel?.postMessage(session.name);
  }

  function putNote(session: Session, note: Note) {
    session.snapshot = {
      ...session.snapshot,
      notes: [...session.snapshot.notes.filter((item) => item.id !== note.id), note],
    };
  }

  function status(session: Session, id: string, value?: SaveStatus) {
    session.statuses = { ...session.statuses, [id]: value };
  }

  async function reload(session: Session) {
    const fresh = await session.repository.load();
    applySnapshot(session, fresh);
  }

  function applySnapshot(session: Session, fresh: NotesSnapshot) {
    session.failed = false;
    const remote = new Map(fresh.notes.map((note) => [note.id, note]));
    for (const [id, draft] of session.drafts) {
      if (remote.get(id)?.revision !== draft.expected) status(session, id, 'conflict');
      remote.set(id, draft.note);
      fresh.attachments.push(...draft.attachments);
    }
    session.snapshot = { ...fresh, notes: [...remote.values()] };
  }

  function onVisible() {
    if (document.visibilityState === 'hidden') flush();
    else if (active.value?.ready) {
      const session = active.value;
      void schedule(session, () => reload(session)).catch(() => undefined);
    }
  }

  function init(): Promise<void> {
    const session = active.value;
    if (!session || (session.ready && !session.failed)) return Promise.resolve();
    if (!channel && typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('meowv-os-desktop-notes');
      channel.onmessage = (event) => {
        const target = active.value;
        if (target?.ready && target.name === event.data)
          void schedule(target, () => reload(target)).catch(() => undefined);
      };
    }
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', flush);
    session.failed = false;
    session.loading ??= schedule(session, async () => {
      const snapshot = await session.repository.load();
      const cutoff = Date.now() - NOTE_LIMITS.trashAge;
      const expired = snapshot.notes.filter(
        (note) => note.deletedAt !== undefined && note.deletedAt <= cutoff,
      );
      if (expired.length)
        await session.repository.purge(
          expired.map((note) => note.id),
          cutoff,
        );
      await reload(session);
      session.ready = true;
      if (expired.length) publish(session);
    })
      .catch(() => {
        session.failed = true;
      })
      .finally(() => {
        session.loading = undefined;
      });
    return session.loading;
  }

  function find(id: string) {
    return notes.value.find((note) => note.id === id);
  }

  function attachmentsFor(id: string) {
    return active.value?.snapshot.attachments.filter((item) => item.noteId === id) ?? [];
  }

  async function create(
    place?: (id: string) => boolean | Promise<boolean>,
  ): Promise<Note | undefined> {
    const session = active.value;
    await init();
    if (!session?.ready || active.value !== session)
      throw new Error(defaultT('notes.storageUnavailable'));
    return schedule(session, async () => {
      const id = crypto.randomUUID();
      const now = Date.now();
      const note: Note = {
        id,
        content: '',
        color: session.snapshot.preferences?.color ?? 'yellow',
        createdAt: now,
        updatedAt: now,
        lastEditedAt: now,
        revision: 1,
      };
      const state = makeCanvasState(id, session.snapshot.notes.length);
      state.zIndex = Math.max(0, ...session.snapshot.canvas.map((item) => item.zIndex)) + 1;
      await session.repository.create(note, state);
      let placed = false;
      try {
        placed = active.value === session && (!place || (await place(id)));
      } finally {
        if (!placed) await session.repository.discardEmpty(id);
      }
      if (!placed) return;
      putNote(session, note);
      session.snapshot = { ...session.snapshot, canvas: [...session.snapshot.canvas, state] };
      publish(session);
      return note;
    });
  }

  function persist(session: Session, id: string): Promise<void> {
    return schedule(session, async () => {
      const draft = session.drafts.get(id);
      if (!draft) return;
      clearTimeout(draft.timer);
      const editing = draft.note;
      const note = { ...editing, revision: draft.expected + 1 };
      const attachments = [...draft.attachments];
      status(session, id, 'saving');
      try {
        await session.repository.save(note, draft.expected, attachments);
        if (draft.note === editing) {
          const refs = noteAttachmentIds(note.content);
          session.snapshot = {
            ...session.snapshot,
            attachments: session.snapshot.attachments.filter(
              (item) => item.noteId !== id || refs.has(item.id),
            ),
          };
          session.drafts.delete(id);
          putNote(session, note);
          status(session, id);
        } else {
          draft.expected = note.revision;
          draft.attachments.splice(0, attachments.length);
        }
        publish(session);
      } catch (error) {
        status(session, id, error instanceof NoteConflict ? 'conflict' : 'failed');
        throw error;
      }
    });
  }

  function change(
    id: string,
    patch: Partial<Pick<Note, 'content' | 'color' | 'deletedAt'>>,
    attachment?: NoteAttachment,
  ) {
    const session = active.value;
    const current = find(id);
    if (!session?.ready || !current) return;
    const now = Date.now();
    const note = {
      ...current,
      ...patch,
      updatedAt: now,
      lastEditedAt:
        patch.content !== undefined && patch.content !== current.content
          ? now
          : current.lastEditedAt,
    };
    const draft = session.drafts.get(id) ?? { note, expected: current.revision, attachments: [] };
    draft.note = note;
    if (attachment) {
      draft.attachments.push(attachment);
      session.snapshot = {
        ...session.snapshot,
        attachments: [...session.snapshot.attachments, attachment],
      };
    }
    putNote(session, note);
    session.drafts.set(id, draft);
    clearTimeout(draft.timer);
    if (session.statuses[id] !== 'conflict') {
      status(session, id, 'saving');
      draft.timer = setTimeout(() => void persist(session, id).catch(() => undefined), 500);
    }
  }

  async function flushSession(session: Session) {
    await Promise.allSettled(
      [...session.drafts.keys()]
        .filter((id) => session.statuses[id] !== 'conflict')
        .map((id) => persist(session, id)),
    );
  }

  function flush() {
    const session = active.value;
    return session ? flushSession(session) : Promise.resolve();
  }

  function save(id: string) {
    const session = active.value;
    return session ? persist(session, id) : Promise.resolve();
  }

  async function savedVersion(id: string) {
    const session = active.value;
    if (!session?.ready) return;
    const snapshot = await session.repository.load();
    if (session === active.value) return snapshot.notes.find((note) => note.id === id);
  }

  async function resolveConflict(id: string, keepDraft: boolean | 'both') {
    const session = active.value;
    if (!session) return;
    const requested = session.drafts.get(id)?.note;
    let overwrite = false;
    await schedule(session, async () => {
      const fresh = await session.repository.load();
      const draft = session.drafts.get(id);
      if (!draft || draft.note !== requested) return;
      const remote = fresh.notes.find((note) => note.id === id);
      if (!keepDraft) {
        clearTimeout(draft.timer);
        session.drafts.delete(id);
        status(session, id);
        applySnapshot(session, fresh);
      } else if (keepDraft === true && remote && !remote.deletedAt) {
        overwrite = true;
        draft.expected = remote.revision;
      } else {
        // 保留两份或原件已删除时，将草稿与附件一起复制成新卡片。
        const replacement = crypto.randomUUID();
        const note = { ...draft.note, id: replacement, deletedAt: undefined, revision: 1 };
        const attachments = session.snapshot.attachments.filter((item) => item.noteId === id);
        const ids = new Map(attachments.map((item) => [item.id, crypto.randomUUID()]));
        note.content = note.content.replace(
          /attachment:([\da-f-]+)/g,
          (full, attachmentId: string) =>
            ids.has(attachmentId) ? 'attachment:' + ids.get(attachmentId) : full,
        );
        const copy = {
          notes: [note],
          canvas: [makeCanvasState(replacement, fresh.notes.length)],
          attachments: attachments.map((item) => ({
            ...item,
            id: ids.get(item.id)!,
            noteId: replacement,
          })),
        };
        await session.repository.merge(copy);
        fresh.notes.push(note);
        fresh.attachments.push(...copy.attachments);
        fresh.canvas.push(...copy.canvas);
        if (draft.note === requested) {
          clearTimeout(draft.timer);
          session.drafts.delete(id);
          status(session, id);
        }
        applySnapshot(session, fresh);
        publish(session);
      }
    });
    if (overwrite && session.drafts.get(id)?.note === requested) await persist(session, id);
  }

  function updateContent(id: string, content: string, attachment?: NoteAttachment) {
    const current = find(id);
    if (!current || current.deletedAt || (current.content === content && !attachment)) return;
    if (
      content.length > NOTE_LIMITS.content / 3 &&
      new TextEncoder().encode(content).length > NOTE_LIMITS.content
    )
      throw new Error(defaultT('notes.noteExceedsSizeLimit'));
    if (attachment && noteAttachmentIds(content).size > NOTE_LIMITS.attachments)
      throw new Error(defaultT('notes.imageLimit'));
    change(id, { content }, attachment);
  }

  async function updatePreferences(value: Partial<NotesPreferences>) {
    const session = active.value;
    if (!session?.ready) return;
    await schedule(session, async () => {
      const next = { ...DEFAULT_NOTES_PREFERENCES, ...session.snapshot.preferences, ...value };
      await session.repository.preferences(next);
      session.snapshot = { ...session.snapshot, preferences: next };
      publish(session);
    });
  }

  function updateColor(id: string, color: NoteColor) {
    const current = find(id);
    if (!current || current.deletedAt || current.color === color) return Promise.resolve();
    change(id, { color });
    return updatePreferences({ color });
  }

  async function markDeleted(id: string, deleted: boolean) {
    const note = find(id);
    if (!note || Boolean(note.deletedAt) === deleted) return;
    change(id, { deletedAt: deleted ? Date.now() : undefined });
    await save(id);
  }

  async function setCanvas(states: readonly NoteCanvasState[]) {
    const session = active.value;
    if (!session?.ready || !states.length) return;
    const copies = states.map((state) => ({ ...state }));
    await schedule(session, async () => {
      await session.repository.layout(copies);
      const canvas = new Map(session.snapshot.canvas.map((state) => [state.noteId, state]));
      copies.forEach((state) => canvas.set(state.noteId, state));
      session.snapshot = { ...session.snapshot, canvas: [...canvas.values()] };
      publish(session);
    });
  }

  async function purge(ids: readonly string[]) {
    const session = active.value;
    if (!session?.ready) return;
    await flushSession(session);
    if (ids.some((id) => session.drafts.has(id)))
      throw new Error(defaultT('notes.noteHasUnsavedChanges'));
    const through = Date.now();
    await schedule(session, async () => {
      await session.repository.purge(ids, through);
      await reload(session);
      publish(session);
    });
  }

  async function merge(snapshot: NotesSnapshot) {
    const session = active.value;
    if (!session?.ready) throw new Error(defaultT('notes.storageUnavailable'));
    await schedule(session, async () => {
      await session.repository.merge(snapshot);
      await reload(session);
      publish(session);
    });
  }

  function snapshot(): NotesSnapshot {
    return active.value?.snapshot ?? { notes: [], canvas: [], attachments: [] };
  }

  onScopeDispose(() => {
    if (typeof document !== 'undefined')
      document.removeEventListener('visibilitychange', onVisible);
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', flush);
    channel?.close();
    channel = undefined;
    for (const session of sessions.values()) void flushSession(session);
  });

  return {
    bindScope,
    eraseScope,
    init,
    ready,
    failed,
    live,
    recent,
    trash,
    find,
    canvas,
    preferences,
    statuses,
    editing,
    attachmentsFor,
    create,
    updateContent,
    updateColor,
    updatePreferences,
    setCanvas,
    markDeleted,
    purge,
    save,
    flush,
    savedVersion,
    resolveConflict,
    merge,
    snapshot,
  };
});
