import { readText, markdownBlob, type FileEncoding } from '@/core/files/text';
import { computed, shallowReactive, shallowRef, ref, onBeforeUnmount } from 'vue';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { WindowFiles } from '@/contracts/files';
import { fileId } from '@/core/files/sessions';
import { FileFailure, fileFailure, type FileSession } from '@/domain/file';
import { defaultT } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { WorkspaceError } from '../types/workspace';
interface Draft {
  id: string;
  name: string;
  text: string;
  encoding?: FileEncoding;
}
export interface Tab extends Draft {
  path?: string;
  session?: FileSession;
  dirty: boolean;
  revision: number;
  locked?: boolean;
  autoDelay?: number;
  saving: boolean;
  draftState?: 'saved' | 'failed';
  fileState?: 'written' | 'created';
}
export function report(e: unknown) {
  if (e instanceof WorkspaceError) {
    if (e.code !== 'CANCELLED') showToast(e.message, { kind: 'warning' });
    return;
  }
  const { code } = fileFailure(e);
  if (code !== 'cancelled' && code !== 'scope')
    showToast(defaultT('files.' + code), { kind: 'warning' });
}
export function useDocuments(
  files: WindowFiles,
  storage: ScopedStorage | null | undefined,
  onSave: (path: string, text: string) => void,
) {
  const tabs = shallowReactive<Tab[]>([]),
    active = shallowRef<Tab>(),
    drafts = ref<Draft[]>([]);
  const opened = new WeakMap<File, { path?: string; tab?: Tab }>();
  const timers = new Map<Tab, ReturnType<typeof setTimeout>>();
  const queue = new Map<Tab, Promise<void>>();
  const failed = new WeakSet<Tab>();
  const draftKey = 'markdown-draft:';
  let alive = true;
  if (storage)
    void storage
      .keys()
      .then(async (keys) => {
        const items = await Promise.all(
          keys
            .filter((k) => k.startsWith(storage.keyOf(draftKey)))
            .map((k) => storage.getJson<Draft>(k.slice(storage.keyOf('').length))),
        );
        if (alive)
          drafts.value = items.filter(
            (d): d is Draft =>
              !!d &&
              typeof d.id === 'string' &&
              typeof d.name === 'string' &&
              typeof d.text === 'string' &&
              !tabs.some((t) => t.id === d.id),
          );
      })
      .catch(() => {});
  function draft(tab: Tab) {
    clearTimeout(timers.get(tab));
    timers.delete(tab);
    if (!storage) {
      failed.add(tab);
      if (tab.dirty) tab.draftState = 'failed';
      if (alive && tab.dirty)
        showToast(defaultT('markdown.storageError'), { kind: 'error', key: 'draft' });
      return;
    }
    const { id, name, text, encoding, dirty, revision } = tab;
    const write = (queue.get(tab) ?? Promise.resolve())
      .then(() =>
        dirty
          ? storage.setJson(draftKey + id, { id, name, text, encoding })
          : storage.remove(draftKey + id),
      )
      .then(() => {
        failed.delete(tab);
        if (dirty && tab.dirty && tab.revision === revision) tab.draftState = 'saved';
      })
      .catch(() => {
        failed.add(tab);
        if (dirty && tab.dirty && tab.revision === revision) tab.draftState = 'failed';
        if (alive) showToast(defaultT('markdown.draftError'), { kind: 'error', key: 'draft' });
      });
    queue.set(tab, write);
    void write.then(() => {
      if (queue.get(tab) === write) queue.delete(tab);
    });
    return write;
  }
  function flushDrafts() {
    for (const tab of timers.keys()) void draft(tab);
  }
  function create(saved?: Draft) {
    const tab = shallowReactive<Tab>({
      name: defaultT('markdown.unnamed'),
      text: '',
      id: fileId(),
      ...saved,
      dirty: !!saved,
      draftState: saved ? 'saved' : undefined,
      saving: false,
      revision: 0,
    });
    if (saved) drafts.value = drafts.value.filter((d) => d.id !== saved.id);
    tabs.push(tab);
    active.value = tab;
    return tab;
  }
  const pendingWrites = new Map<Tab, number>();
  function schedule(tab: Tab) {
    clearTimeout(pendingWrites.get(tab));
    pendingWrites.delete(tab);
    if (
      !alive ||
      !tab.autoDelay ||
      tab.locked ||
      !tab.session?.handle?.createWritable ||
      !tabs.includes(tab)
    )
      return;
    const session = tab.session;
    pendingWrites.set(
      tab,
      window.setTimeout(() => {
        pendingWrites.delete(tab);
        if (
          !alive ||
          !tabs.includes(tab) ||
          !tab.autoDelay ||
          tab.locked ||
          !tab.dirty ||
          tab.session !== session
        )
          return;
        if (tab.saving) schedule(tab);
        else void save(tab, false, true);
      }, tab.autoDelay),
    );
  }
  function change(tab: Tab, text: string) {
    if (tab.locked) return;
    schedule(tab);
    tab.text = text;
    tab.revision++;
    tab.dirty = true;
    tab.draftState = undefined;
    tab.fileState = undefined;
    clearTimeout(timers.get(tab));
    timers.set(
      tab,
      setTimeout(() => draft(tab), 450),
    );
  }
  async function receive(session: FileSession) {
    const { file } = session;
    const origin = opened.get(file);
    opened.delete(file);
    if (!alive || session.signal.aborted) throw new FileFailure('scope');
    if (origin?.tab) {
      origin.tab.session = session;
      origin.tab.name = file.name;
      origin.tab.path = undefined;
      return;
    }
    if (file.size > 4 * 1024 ** 2) {
      showToast(defaultT('markdown.fileLimit'), { kind: 'warning' });
      throw new FileFailure('cancelled');
    }
    for (const tab of tabs) {
      const same =
        session.handle &&
        (await tab.session?.handle?.isSameEntry?.(session.handle).catch(() => false));
      if (!alive || session.signal.aborted) throw new FileFailure('scope');
      if (same && tabs.includes(tab)) {
        if (origin?.path) tab.path = origin.path;
        active.value = tab;
        return;
      }
    }
    const { text, encoding } = await readText(file, true);
    if (!alive || session.signal.aborted) throw new FileFailure('scope');

    const tab = create();
    Object.assign(tab, { text, encoding, session, path: origin?.path, name: file.name });
  }
  const stop = files.receive(receive);
  async function openFile(file: File, handle: FileSystemFileHandle, path?: string, tab?: Tab) {
    opened.set(file, { path, tab });
    await files.open({ file, handle, source: 'app' });
  }
  async function save(tab: Tab, as = false, automatic = false) {
    if (tab.saving) return;
    if (automatic && (!tab.session?.handle || tab.locked)) return;
    if (!automatic) {
      clearTimeout(pendingWrites.get(tab));
      pendingWrites.delete(tab);
    }
    tab.saving = true;
    const { text, revision, session } = tab;
    const data = markdownBlob(text, tab.encoding);
    try {
      const result =
        as || !session
          ? await files.saveAs(data, tab.name)
          : automatic
            ? await files.save(session, data, 'automatic')
            : await files.save(session, data);
      if (!alive) return;
      if (result.status === 'download') {
        showToast(defaultT('documents.copyDownloadStarted'));
        return;
      }
      const savedAs = as || !session || session.handle !== result.handle;
      if (savedAs) {
        tab.autoDelay = undefined;
        try {
          await openFile(result.file, result.handle, undefined, tab);
        } catch {
          if (alive && tabs.includes(tab)) {
            tab.session = undefined;
            tab.path = undefined;
            showToast(defaultT('files.savedUnbound'), { kind: 'warning' });
          }
          return;
        }
      }
      if (!alive || !tabs.includes(tab)) return;
      if (!automatic)
        showToast(
          defaultT(savedAs ? 'documents.newFileSaved' : 'documents.fileSaved', {
            name: result.file.name,
          }),
        );
      if (tab.path) onSave(tab.path, text);
      if (revision === tab.revision) {
        tab.dirty = false;
        tab.draftState = undefined;
        tab.fileState = savedAs ? 'created' : 'written';
        await draft(tab);
      }
    } catch (e) {
      if (automatic) tab.autoDelay = undefined;
      report(e);
    } finally {
      tab.saving = false;
    }
  }
  async function reload(tab: Tab) {
    const { session, revision } = tab;
    if (!session || tab.saving || !confirm(defaultT('markdown.reloadPrompt'))) return;
    tab.saving = true;
    try {
      const { file, acceptRevision } = await files.readRevision(session);
      if (file.size > 4 * 1024 ** 2) throw new FileFailure('unsupported');
      const { text, encoding } = await readText(file, true);
      if (!alive || !tabs.includes(tab) || tab.session !== session || tab.revision !== revision)
        return;

      acceptRevision(() => {
        tab.text = text;
        tab.encoding = encoding;
        tab.dirty = false;
        tab.draftState = undefined;
        tab.fileState = undefined;
        tab.revision++;
      });
      await draft(tab);
    } catch (e) {
      report(e);
    } finally {
      tab.saving = false;
    }
  }
  function allow(items: Tab[]) {
    if (items.some((t) => t.saving)) {
      showToast(defaultT('markdown.waitSaving'));
      return false;
    }
    return !items.some((t) => t.dirty) || confirm(defaultT('markdown.keepDraft'));
  }
  async function close(tab: Tab) {
    if (!allow([tab])) return;
    if (tab.dirty) {
      const revision = tab.revision;
      await draft(tab);
      if (tab.revision !== revision || !tabs.includes(tab) || tab.saving) return;
      if (failed.has(tab)) {
        if (!confirm(defaultT('markdown.discardTab'))) return;
      } else
        drafts.value.push({ id: tab.id, name: tab.name, text: tab.text, encoding: tab.encoding });
    }
    tabs.splice(tabs.indexOf(tab), 1);
    if (active.value === tab) active.value = tabs.at(-1);
  }
  files.canClose = async () => {
    if (!allow(tabs)) return false;
    const snapshot = tabs.map((tab) => ({ tab, revision: tab.revision }));
    await Promise.all(tabs.filter((t) => t.dirty).map(draft));
    const unchanged =
      snapshot.length === tabs.length &&
      snapshot.every(
        ({ tab, revision }) => tabs.includes(tab) && !tab.saving && revision === tab.revision,
      );
    if (!unchanged) return false;
    const unsaved = tabs.filter((t) => t.dirty && failed.has(t));
    if (!unsaved.length) return true;
    if (!confirm(defaultT('markdown.discard'))) return false;
    for (const tab of unsaved) tab.dirty = false;
    return true;
  };
  onBeforeUnmount(() => {
    alive = false;
    pendingWrites.forEach((timer) => clearTimeout(timer));
    stop();
    delete files.canClose;
    for (const tab of tabs) if (tab.dirty) void draft(tab);
  });
  return {
    tabs,
    flushDrafts,
    active,
    drafts,
    create,
    change,
    close,
    openFile,
    save,
    reload,
    dirty: computed(() => tabs.some((t) => t.dirty)),
  };
}
