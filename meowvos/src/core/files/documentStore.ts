import { withIndexedDbStore } from '@/core/storage/indexedDbStore';
import { fileId } from './sessions';

export interface DocumentInfo {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  revision: string;
}
export interface LocalDocument<T> extends DocumentInfo {
  content: T;
  history?: T[];
  historyDates?: number[];
}
const database = 'meowv-os-documents';
const store = 'documents';
const range = (prefix: string[]) => IDBKeyRange.bound(prefix, [...prefix, []]);
export function eraseDocuments(scope: string) {
  return withIndexedDbStore(database, store, 'readwrite', (s) => s.delete(range([scope])));
}
export class DocumentConflict extends Error {}
export interface DocumentAssets<T> {
  separate(content: T): { content: T; assets: Record<string, string> };
  restore(content: T, assets: Record<string, string>): T;
}
export function documentStore<T>(scope: string, app: string, codec?: DocumentAssets<T>) {
  const key = (type: string, id: string) => [scope, app, type, id];
  return {
    list: () =>
      withIndexedDbStore<DocumentInfo[]>(database, store, 'readonly', (s) =>
        s.getAll(range([scope, app, 'info'])),
      ),
    async read(id: string): Promise<LocalDocument<T> | undefined> {
      // 在同一事务内取正文和附件，避免跨版本拼接。
      let images: IDBRequest | undefined;
      const doc = await withIndexedDbStore<LocalDocument<T> | undefined>(
        database,
        store,
        'readonly',
        (s) => {
          if (codec) images = s.get(key('assets', id));
          return s.get(key('doc', id));
        },
      );
      if (codec && doc) doc.content = codec.restore(doc.content, images?.result ?? {});
      return doc;
    },
    async write(doc: LocalDocument<T> | DocumentInfo, remove = false) {
      const { id, title, createdAt, revision } = doc;
      const info = { id, title, createdAt, updatedAt: Date.now(), revision: fileId() };
      let conflict = false;
      await withIndexedDbStore(database, store, 'readwrite', (s) => {
        const meta = key('info', id),
          body = key('doc', id);
        const request = s.get(meta);
        request.onsuccess = () => {
          if ((request.result?.revision ?? '') !== revision) {
            conflict = true;
            return;
          }
          try {
            if (remove) {
              s.delete(meta);
              s.delete(body);
              if (codec) s.delete(key('assets', id));
            } else if ('content' in doc) {
              s.put(info, meta);
              const packed = codec?.separate(doc.content);
              if (packed) s.put(packed.assets, key('assets', id));
              s.put({ ...doc, ...info, content: packed?.content ?? doc.content }, body);
            } else s.transaction.abort();
          } catch {
            s.transaction.abort();
          }
        };
        return request;
      });
      if (conflict) throw new DocumentConflict();
      return info;
    },
  };
}
