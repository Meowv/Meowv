import type { Entry, FileEntry, ZipReader } from '@zip.js/zip.js';
import { safeName } from '@/core/files/browser';
import { displayName } from '../shared/presentation';

const maxSize = 32 * 1024 ** 2;
export interface LocalEntry {
  filename: string;
  directory: false;
  externalFileAttributes: number;
  uncompressedSize: number;
  compressedSize: number;
  encrypted: boolean;
  read: (signal: AbortSignal) => Promise<Blob>;
}
type Member = FileEntry | LocalEntry;
type TreeEntry =
  Entry | LocalEntry | { directory: true; filename: string; externalFileAttributes: number };
export type ArchiveNode = {
  name: string;
  path: string;
  children: ArchiveNode[];
  entry?: Member;
};
export async function listEntries(reader: ZipReader<Blob>, signal: AbortSignal) {
  const entries: Entry[] = [];
  let length = 0;
  for await (const entry of reader.getEntriesGenerator()) {
    signal.throwIfAborted();
    length += entry.filename.length;
    if (entries.length >= 2000 || length > 256 * 1024) throw new RangeError();
    entries.push(entry);
  }
  signal.throwIfAborted();
  return entries;
}

function partsOf(entry: TreeEntry) {
  const path = entry.directory ? entry.filename.replace(/\/$/, '') : entry.filename;
  const parts = path.split('/');
  const type = (entry.externalFileAttributes >>> 16) & 0xf000;
  if (type && type !== (entry.directory ? 0x4000 : 0x8000)) return;
  if (
    parts.length > 32 ||
    parts.some(
      (name) => !name || name.length > 255 || safeName(name) !== name || displayName(name) !== name,
    )
  )
    return;
  return parts;
}

export function archiveTree(entries: TreeEntry[]) {
  const root: ArchiveNode = { name: '', path: '', children: [] };
  const nodes = new Map<string, ArchiveNode>();
  let blocked = 0;
  for (const entry of entries) {
    const parts = partsOf(entry);
    if (!parts) {
      blocked++;
      continue;
    }
    let parent = root;
    for (const [index, name] of parts.entries()) {
      const path = parent.path ? parent.path + '/' + name : name;
      const file = index === parts.length - 1 && !entry.directory ? entry : undefined;
      let node = nodes.get(path);
      if (node) {
        if (file || node.entry) throw new Error();
      } else {
        if (nodes.size >= 4000) throw new RangeError();
        node = { name, path, children: [], entry: file };
        nodes.set(path, node);
        parent.children.push(node);
      }
      parent = node;
    }
  }
  const collator = new Intl.Collator(undefined, { numeric: true });
  function sort(node: ArchiveNode) {
    node.children.sort(
      (a, b) => Number(!!a.entry) - Number(!!b.entry) || collator.compare(a.name, b.name),
    );
    for (const child of node.children) if (!child.entry) sort(child);
  }
  sort(root);
  return { root, nodes, blocked };
}
export function blockedReason(entry: Member) {
  if (entry.encrypted) return 'archiveEncrypted';
  const { uncompressedSize: size, compressedSize: packed } = entry;
  if (
    !Number.isSafeInteger(size) ||
    !Number.isSafeInteger(packed) ||
    size < 0 ||
    packed < 0 ||
    size > maxSize ||
    size > Math.max(1024 ** 2, packed * 200)
  )
    return 'archiveLimit';
}
export async function extractFile(entry: Member, signal: AbortSignal) {
  signal.throwIfAborted();
  const name = partsOf(entry)?.at(-1);
  if (!name || blockedReason(entry)) throw new Error();
  const expected = entry.uncompressedSize;
  if ('read' in entry) {
    const blob = await entry.read(signal);
    signal.throwIfAborted();
    if (blob.size !== expected) throw new Error();
    return new File([blob], name, { lastModified: 0 });
  }
  const chunks: BlobPart[] = [];
  let bytes = 0;
  await entry.getData(
    new WritableStream<Uint8Array>({
      write(chunk) {
        signal.throwIfAborted();
        bytes += chunk.byteLength;
        if (bytes > expected || bytes > maxSize) throw new RangeError();
        chunks.push(chunk.slice());
      },
    }),
    { signal, strictness: 'strict', checkSignature: true, checkOverlappingEntry: true },
  );
  signal.throwIfAborted();
  if (bytes !== expected) throw new Error();
  return new File(chunks, name, { lastModified: entry.lastModDate?.getTime() || 0 });
}

export function comicPages(entries: Entry[]) {
  const { nodes } = archiveTree(entries);
  const pages: FileEntry[] = [];
  let total = 0;
  for (const node of nodes.values()) {
    const file = node.entry;
    if (
      !file ||
      'read' in file ||
      blockedReason(file) ||
      !/[.](?:png|jpe?g|webp|avif)$/i.test(node.name) ||
      file.filename.split('/').some((part) => part.startsWith('.') || part === '__MACOSX')
    )
      continue;
    total += file.uncompressedSize;
    if (total > 512 * 1024 ** 2) throw new RangeError();
    pages.push(file);
  }
  const collator = new Intl.Collator(undefined, { numeric: true });
  return pages.sort((a, b) => collator.compare(a.filename, b.filename));
}
