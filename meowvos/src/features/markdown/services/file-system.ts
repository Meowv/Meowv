import {
  AUDIO_EXTENSIONS,
  BOOK_EXTENSIONS,
  DRAW_EXTENSIONS,
  IMAGE_EXTENSIONS,
  MARKDOWN_EXTENSIONS,
  MIND_EXTENSIONS,
  OFFICE_EXTENSIONS,
  PDF_EXTENSIONS,
  SQLITE_EXTENSIONS,
  TEXT_EXTENSIONS,
  VIDEO_EXTENSIONS,
  WorkspaceError,
  type WorkspaceDirectoryNode,
  type WorkspaceFileCategory,
  type WorkspaceFileNode,
  type WorkspaceNode,
  type WorkspacePermissionMode,
  type WorkspaceScanOptions,
  type WorkspaceScanResult,
} from '../types/workspace';

export interface OpenDirectoryOptions {
  id?: string;
  mode?: WorkspacePermissionMode;
  startIn?: FileSystemHandle | string;
}

export interface DeleteEntryOptions {
  recursive?: boolean;
}

const DEFAULT_PICKER_ID = 'meowv-markdown-workspace';
const TEXT_EXTENSION_SET = normalizeExtensions(TEXT_EXTENSIONS);
const AUDIO_EXTENSION_SET = normalizeExtensions(AUDIO_EXTENSIONS);
const VIDEO_EXTENSION_SET = normalizeExtensions(VIDEO_EXTENSIONS);
const OFFICE_EXTENSION_SET = normalizeExtensions(OFFICE_EXTENSIONS);
const PDF_EXTENSION_SET = normalizeExtensions(PDF_EXTENSIONS);
const DRAW_EXTENSION_SET = normalizeExtensions(DRAW_EXTENSIONS);
const MIND_EXTENSION_SET = normalizeExtensions(MIND_EXTENSIONS);
const BOOK_EXTENSION_SET = normalizeExtensions(BOOK_EXTENSIONS);
const SQLITE_EXTENSION_SET = normalizeExtensions(SQLITE_EXTENSIONS);
const TEXT_FILE_NAMES = new Set([
  'authors',
  'changelog',
  'contributors',
  'copying',
  'dockerfile',
  'license',
  'makefile',
  'notice',
  'readme',
]);
const TEXT_SNIFF_BYTES = 4096;

function getWindow(): Window | undefined {
  return typeof window === 'undefined' ? undefined : window;
}

export function isFileSystemAccessSupported(target: Window | undefined = getWindow()): boolean {
  return typeof target?.showDirectoryPicker === 'function';
}

export function toWorkspaceError(
  error: unknown,
  fallbackMessage = '文件系统操作失败。',
): WorkspaceError {
  if (error instanceof WorkspaceError) {
    return error;
  }

  const name =
    typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string'
      ? error.name
      : '';

  switch (name) {
    case 'AbortError':
      return new WorkspaceError('CANCELLED', '操作已取消。', { cause: error });
    case 'NotAllowedError':
    case 'SecurityError':
    case 'NoModificationAllowedError':
      return new WorkspaceError('PERMISSION_DENIED', '没有访问该文件或文件夹的权限。', {
        cause: error,
      });
    case 'NotFoundError':
      return new WorkspaceError('NOT_FOUND', '文件或文件夹不存在。', {
        cause: error,
      });
    case 'ConstraintError':
    case 'PathExistsError':
      return new WorkspaceError('ALREADY_EXISTS', '同名文件或文件夹已存在。', { cause: error });
    case 'TypeMismatchError':
      return new WorkspaceError('INVALID_PATH', '路径类型不匹配。', {
        cause: error,
      });
    default:
      return new WorkspaceError('OPERATION_FAILED', fallbackMessage, {
        cause: error,
      });
  }
}

export async function openDirectory(
  options: OpenDirectoryOptions = {},
): Promise<FileSystemDirectoryHandle> {
  const target = getWindow();
  const picker = target?.showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new WorkspaceError(
      'UNSUPPORTED',
      '当前浏览器不支持 File System Access API，请使用最新版 Chrome 或 Edge。',
    );
  }

  try {
    return await picker.call(target, {
      id: options.id ?? DEFAULT_PICKER_ID,
      mode: options.mode ?? 'readwrite',
      startIn: options.startIn,
    });
  } catch (error) {
    throw toWorkspaceError(error, '无法打开本地文件夹。');
  }
}

export const openWorkspaceDirectory = openDirectory;

export async function ensurePermission(
  handle: FileSystemHandle,
  mode: WorkspacePermissionMode = 'readwrite',
  requestIfNeeded = true,
): Promise<boolean> {
  if (
    typeof handle.queryPermission !== 'function' ||
    typeof handle.requestPermission !== 'function'
  ) {
    throw new WorkspaceError('UNSUPPORTED', '当前浏览器无法查询本地文件访问权限。');
  }

  const descriptor: FileSystemHandlePermissionDescriptor = { mode };

  try {
    const current = await handle.queryPermission(descriptor);
    if (current === 'granted') {
      return true;
    }

    if (!requestIfNeeded) {
      return false;
    }

    const requested = await handle.requestPermission(descriptor);
    if (requested !== 'granted') {
      throw new WorkspaceError(
        'PERMISSION_DENIED',
        mode === 'readwrite'
          ? '需要文件夹读写权限才能保存更改。'
          : '需要文件夹读取权限才能打开工作空间。',
      );
    }

    return true;
  } catch (error) {
    throw toWorkspaceError(error, '无法确认本地文件访问权限。');
  }
}

export async function hasPermission(
  handle: FileSystemHandle,
  mode: WorkspacePermissionMode = 'read',
): Promise<boolean> {
  return ensurePermission(handle, mode, false);
}

function normalizeExtensions(extensions: readonly string[]): Set<string> {
  return new Set(
    extensions.map((extension) => {
      const normalized = extension.trim().toLowerCase();
      return normalized.startsWith('.') ? normalized : `.${normalized}`;
    }),
  );
}

export function getFileExtension(name: string): string {
  const normalizedName = name.toLowerCase();
  if (normalizedName.endsWith('.mermaid.json')) {
    return '.mermaid.json';
  }
  const lastDot = name.lastIndexOf('.');
  return lastDot < 0 ? '' : name.slice(lastDot).toLowerCase();
}

export function isMarkdownFile(name: string): boolean {
  return normalizeExtensions(MARKDOWN_EXTENSIONS).has(getFileExtension(name));
}

export function isMermaidFile(name: string): boolean {
  const extension = getFileExtension(name);
  return extension === '.mmd' || extension === '.mermaid' || extension === '.mermaid.json';
}

export function isImageFile(name: string): boolean {
  return normalizeExtensions(IMAGE_EXTENSIONS).has(getFileExtension(name));
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new WorkspaceError('CANCELLED', '目录扫描已取消。', {
      cause: signal.reason,
    });
  }
}

function compareNodes(left: WorkspaceNode, right: WorkspaceNode): number {
  if (left.kind !== right.kind) {
    return left.kind === 'directory' ? -1 : 1;
  }

  return left.name.localeCompare(right.name, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

interface ScanContext {
  seen: number;
  documentExtensions: Set<string>;
  imageExtensions: Set<string>;
  includeImagesInTree: boolean;
  includeOtherFiles: boolean;
  documents: WorkspaceFileNode[];
  assets: WorkspaceFileNode[];
  files: WorkspaceFileNode[];
  signal?: AbortSignal;
}

function categorizeFile(
  name: string,
  extension: string,
  context: ScanContext,
): WorkspaceFileCategory {
  if (context.documentExtensions.has(extension)) {
    return 'markdown';
  }
  if (TEXT_EXTENSION_SET.has(extension) || TEXT_FILE_NAMES.has(name.toLowerCase())) {
    return 'text';
  }
  if (context.imageExtensions.has(extension)) {
    return 'image';
  }
  if (AUDIO_EXTENSION_SET.has(extension)) {
    return 'audio';
  }
  if (VIDEO_EXTENSION_SET.has(extension)) {
    return 'video';
  }
  if (OFFICE_EXTENSION_SET.has(extension)) {
    return 'office';
  }
  if (PDF_EXTENSION_SET.has(extension)) {
    return 'pdf';
  }
  if (DRAW_EXTENSION_SET.has(extension)) {
    return 'draw';
  }
  if (MIND_EXTENSION_SET.has(extension)) {
    return 'mind';
  }
  if (BOOK_EXTENSION_SET.has(extension)) {
    return 'book';
  }
  if (SQLITE_EXTENSION_SET.has(extension)) {
    return 'sqlite';
  }
  return 'other';
}

async function isLikelyTextFile(handle: FileSystemFileHandle): Promise<boolean> {
  try {
    const file = await handle.getFile();
    const bytes = new Uint8Array(await file.slice(0, TEXT_SNIFF_BYTES).arrayBuffer());
    if (bytes.length === 0) {
      return true;
    }

    let controlBytes = 0;
    for (const byte of bytes) {
      if (byte === 0) {
        return false;
      }
      if (byte < 32 && byte !== 9 && byte !== 10 && byte !== 12 && byte !== 13) {
        controlBytes += 1;
      }
    }
    if (controlBytes / bytes.length > 0.01) {
      return false;
    }

    new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true });
    return true;
  } catch {
    return false;
  }
}

async function scanDirectory(
  handle: FileSystemDirectoryHandle,
  path: string,
  context: ScanContext,
): Promise<WorkspaceDirectoryNode> {
  throwIfAborted(context.signal);

  const children: WorkspaceNode[] = [];

  for await (const [name, childHandle] of handle.entries()) {
    throwIfAborted(context.signal);
    if (++context.seen > 5000 || path.split('/').length > 48)
      throw new WorkspaceError('OPERATION_FAILED', '目录过大，请打开较小的子文件夹。');
    if (
      name.startsWith('.') ||
      (childHandle.kind === 'directory' &&
        ['node_modules', 'dist', 'build', 'coverage', 'target'].includes(name))
    ) {
      continue;
    }
    const childPath = path ? `${path}/${name}` : name;

    if (isDirectoryHandle(childHandle)) {
      children.push(await scanDirectory(childHandle, childPath, context));
      continue;
    }
    if (!isFileHandle(childHandle)) {
      continue;
    }

    const extension = getFileExtension(name);
    let category = categorizeFile(name, extension, context);
    if (category === 'other' && !extension && (await isLikelyTextFile(childHandle))) {
      category = 'text';
    }
    const fileNode: WorkspaceFileNode = {
      kind: 'file',
      name,
      path: childPath,
      extension,
      category,
      handle: childHandle,
    };
    context.files.push(fileNode);

    if (category === 'markdown') {
      if (!isMermaidFile(name)) {
        context.documents.push(fileNode);
      }
      children.push(fileNode);
    } else if (category === 'image') {
      context.assets.push(fileNode);
      if (context.includeImagesInTree) {
        children.push(fileNode);
      }
    } else if (context.includeOtherFiles) {
      children.push(fileNode);
    }
  }

  children.sort(compareNodes);

  return {
    kind: 'directory',
    name: handle.name,
    path,
    handle,
    children,
  };
}

export async function scanWorkspace(
  rootHandle: FileSystemDirectoryHandle,
  options: WorkspaceScanOptions = {},
): Promise<WorkspaceScanResult> {
  await ensurePermission(rootHandle, 'read');

  const context: ScanContext = {
    seen: 0,
    documentExtensions: normalizeExtensions(options.documentExtensions ?? MARKDOWN_EXTENSIONS),
    imageExtensions: normalizeExtensions(options.imageExtensions ?? IMAGE_EXTENSIONS),
    includeImagesInTree: options.includeImagesInTree ?? false,
    includeOtherFiles: options.includeOtherFiles ?? false,
    documents: [],
    assets: [],
    files: [],
    signal: options.signal,
  };

  try {
    const root = await scanDirectory(rootHandle, '', context);
    context.documents.sort((left, right) =>
      left.path.localeCompare(right.path, undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
    );
    context.assets.sort((left, right) =>
      left.path.localeCompare(right.path, undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
    );

    return {
      root,
      files: context.files,
      documents: context.documents,
      assets: context.assets,
    };
  } catch (error) {
    throw toWorkspaceError(error, '无法读取工作空间目录。');
  }
}

export const readWorkspace = scanWorkspace;

function assertEntryName(name: string): void {
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    name.includes('/') ||
    name.includes('\\') ||
    name.includes('\0')
  ) {
    throw new WorkspaceError('INVALID_PATH', '文件或文件夹名称无效。');
  }
}

function splitWorkspacePath(path: string): string[] {
  if (path.includes('\0')) {
    throw new WorkspaceError('INVALID_PATH', '路径中包含无效字符。');
  }

  const normalized = path.replaceAll('\\', '/');
  const segments: string[] = [];

  for (const segment of normalized.split('/')) {
    if (!segment || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (segments.length === 0) {
        throw new WorkspaceError('INVALID_PATH', '路径不能超出工作空间。');
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  return segments;
}

export function normalizeWorkspacePath(path: string): string {
  return splitWorkspacePath(path).join('/');
}

function stripQueryAndHash(value: string): string {
  const queryIndex = value.indexOf('?');
  const hashIndex = value.indexOf('#');
  const cutAt = [queryIndex, hashIndex]
    .filter((index) => index >= 0)
    .reduce((lowest, index) => Math.min(lowest, index), value.length);

  return value.slice(0, cutAt);
}

function decodePath(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new WorkspaceError('INVALID_PATH', '资源路径编码无效。');
  }
}

/**
 * 将 Markdown 中的相对资源路径转换为工作空间根目录下的路径。
 * 外部 URL、锚点和越出根目录的路径返回 null。
 */
export function resolveRelativePath(fromFilePath: string, targetPath: string): string | null {
  const target = targetPath.trim();
  if (
    !target ||
    target.startsWith('#') ||
    target.startsWith('//') ||
    /^[a-z][a-z\d+.-]*:/i.test(target)
  ) {
    return null;
  }

  const withoutQuery = stripQueryAndHash(target);
  const decodedTarget = decodePath(
    withoutQuery.startsWith('<') && withoutQuery.endsWith('>')
      ? withoutQuery.slice(1, -1)
      : withoutQuery,
  );

  try {
    const baseSegments = decodedTarget.startsWith('/')
      ? []
      : splitWorkspacePath(fromFilePath).slice(0, -1);
    const targetSegments = decodedTarget.replace(/^\/+/, '').split('/');

    for (const segment of targetSegments) {
      if (!segment || segment === '.') {
        continue;
      }
      if (segment === '..') {
        if (baseSegments.length === 0) {
          return null;
        }
        baseSegments.pop();
      } else {
        baseSegments.push(segment);
      }
    }

    return baseSegments.join('/');
  } catch (error) {
    if (error instanceof WorkspaceError) {
      return null;
    }
    throw error;
  }
}

async function findChildByName(
  directory: FileSystemDirectoryHandle,
  name: string,
): Promise<FileSystemHandle | null> {
  for await (const [entryName, handle] of directory.entries()) {
    if (entryName === name) {
      return handle;
    }
  }
  return null;
}

function isDirectoryHandle(handle: FileSystemHandle): handle is FileSystemDirectoryHandle {
  return handle.kind === 'directory';
}

function isFileHandle(handle: FileSystemHandle): handle is FileSystemFileHandle {
  return handle.kind === 'file';
}

export async function findEntryByPath(
  rootHandle: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<FileSystemHandle | null> {
  await ensurePermission(rootHandle, 'read');

  try {
    const segments = splitWorkspacePath(relativePath);
    if (segments.length === 0) {
      return rootHandle;
    }

    let current: FileSystemHandle = rootHandle;
    for (const segment of segments) {
      if (!isDirectoryHandle(current)) {
        return null;
      }

      const next = await findChildByName(current, segment);
      if (!next) {
        return null;
      }
      current = next;
    }

    return current;
  } catch (error) {
    throw toWorkspaceError(error, '无法查找指定路径。');
  }
}

export const getEntryByRelativePath = findEntryByPath;

export async function getFileHandleByRelativePath(
  rootHandle: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<FileSystemFileHandle | null> {
  const handle = await findEntryByPath(rootHandle, relativePath);
  return handle && isFileHandle(handle) ? handle : null;
}

export async function getDirectoryHandleByRelativePath(
  rootHandle: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<FileSystemDirectoryHandle | null> {
  const handle = await findEntryByPath(rootHandle, relativePath);
  return handle && isDirectoryHandle(handle) ? handle : null;
}

export async function readFile(handle: FileSystemFileHandle): Promise<File> {
  await ensurePermission(handle, 'read');

  try {
    return await handle.getFile();
  } catch (error) {
    throw toWorkspaceError(error, `无法读取文件“${handle.name}”。`);
  }
}

export async function readTextFile(handle: FileSystemFileHandle): Promise<string> {
  const file = await readFile(handle);
  try {
    return await file.text();
  } catch (error) {
    throw toWorkspaceError(error, `无法读取文件“${handle.name}”的文本内容。`);
  }
}

export const getAssetFile = readFile;

async function writeToFile(
  handle: FileSystemFileHandle,
  data: FileSystemWriteChunkType,
): Promise<void> {
  let writable: FileSystemWritableFileStream | undefined;
  let closed = false;

  try {
    writable = await handle.createWritable();
    await writable.write(data);
    await writable.close();
    closed = true;
  } catch (error) {
    if (writable && !closed) {
      try {
        await writable.abort();
      } catch {
        // 原错误更能说明失败原因，忽略回滚流时的附加错误。
      }
    }
    throw toWorkspaceError(error, `无法写入文件“${handle.name}”。`);
  }
}

export async function writeTextFile(handle: FileSystemFileHandle, content: string): Promise<void> {
  await ensurePermission(handle, 'readwrite');
  await writeToFile(handle, content);
}

async function assertEntryDoesNotExist(
  parent: FileSystemDirectoryHandle,
  name: string,
): Promise<void> {
  // 由文件系统判定同名，避免大小写不敏感的磁盘把另一个名称解析到原文件。
  try {
    await parent.getFileHandle(name);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return;
    if (!(error instanceof DOMException && error.name === 'TypeMismatchError')) throw error;
  }
  throw new WorkspaceError('ALREADY_EXISTS', `“${name}”已存在，请使用其他名称。`);
}

export async function createFile(
  parent: FileSystemDirectoryHandle,
  name: string,
  content: FileSystemWriteChunkType = '',
): Promise<FileSystemFileHandle> {
  assertEntryName(name);
  await ensurePermission(parent, 'readwrite');

  try {
    await assertEntryDoesNotExist(parent, name);
    const handle = await parent.getFileHandle(name, { create: true });
    try {
      await writeToFile(handle, content);
      return handle;
    } catch (error) {
      try {
        await parent.removeEntry(name);
      } catch {
        // 保留原始写入错误。
      }
      throw error;
    }
  } catch (error) {
    throw toWorkspaceError(error, `无法创建文件“${name}”。`);
  }
}

export async function createMarkdownFile(
  parent: FileSystemDirectoryHandle,
  name: string,
  content = '',
): Promise<FileSystemFileHandle> {
  const extension = getFileExtension(name);
  const finalName = extension ? name : `${name}.md`;

  if (!isMarkdownFile(finalName)) {
    throw new WorkspaceError('INVALID_FILE_TYPE', '请选择 Markdown 或 TXT 文件。');
  }

  return createFile(parent, finalName, content);
}

export async function createDirectory(
  parent: FileSystemDirectoryHandle,
  name: string,
): Promise<FileSystemDirectoryHandle> {
  assertEntryName(name);
  await ensurePermission(parent, 'readwrite');

  try {
    await assertEntryDoesNotExist(parent, name);
    return await parent.getDirectoryHandle(name, { create: true });
  } catch (error) {
    throw toWorkspaceError(error, `无法创建文件夹“${name}”。`);
  }
}

export async function deleteEntry(
  parent: FileSystemDirectoryHandle,
  name: string,
  options: DeleteEntryOptions | boolean = {},
): Promise<void> {
  assertEntryName(name);
  await ensurePermission(parent, 'readwrite');

  const recursive = typeof options === 'boolean' ? options : (options.recursive ?? false);

  try {
    if (!(await findChildByName(parent, name))) {
      throw new WorkspaceError('NOT_FOUND', `“${name}”不存在。`);
    }
    await parent.removeEntry(name, { recursive });
  } catch (error) {
    throw toWorkspaceError(error, `无法删除“${name}”。`);
  }
}

interface FileSnapshot {
  handle: FileSystemFileHandle;
  file: File;
}
interface DirectorySnapshot {
  handle: FileSystemDirectoryHandle;
  children: Map<string, FileSnapshot | DirectorySnapshot>;
}

async function snapshotEntry(
  handle: FileSystemHandle,
  state: { count: number; bytes: number; signal?: AbortSignal },
  depth = 0,
): Promise<FileSnapshot | DirectorySnapshot> {
  throwIfAborted(state.signal);
  if (++state.count > 5000 || depth > 48)
    throw new WorkspaceError('OPERATION_FAILED', '目录过大，请在系统文件管理器中移动。');
  if (isFileHandle(handle)) {
    const file = await handle.getFile();
    state.bytes += file.size;
    if (state.bytes > 512 * 1024 ** 2)
      throw new WorkspaceError(
        'OPERATION_FAILED',
        '移动内容超过 512 MB，请在系统文件管理器中移动。',
      );
    return { handle, file };
  }
  if (!isDirectoryHandle(handle)) throw new WorkspaceError('INVALID_PATH', '不支持的文件类型。');
  const children: DirectorySnapshot['children'] = new Map();
  for await (const [name, child] of handle.entries())
    children.set(name, await snapshotEntry(child, state, depth + 1));
  return { handle, children };
}

async function copySnapshot(
  source: FileSnapshot | DirectorySnapshot,
  parent: FileSystemDirectoryHandle,
  name: string,
  signal?: AbortSignal,
): Promise<FileSystemHandle> {
  throwIfAborted(signal);
  await assertEntryDoesNotExist(parent, name);
  if ('file' in source) {
    const dest = await parent.getFileHandle(name, { create: true });
    await writeToFile(dest, source.file);
    return dest;
  }
  const dir = await parent.getDirectoryHandle(name, { create: true });
  for (const [childName, child] of source.children)
    await copySnapshot(child, dir, childName, signal);
  return dir;
}

async function unchanged(
  source: FileSnapshot | DirectorySnapshot,
  current: FileSystemHandle,
  signal?: AbortSignal,
): Promise<boolean> {
  throwIfAborted(signal);
  if (!(await source.handle.isSameEntry(current))) return false;
  if ('file' in source) {
    const file = await source.handle.getFile();
    return file.size === source.file.size && file.lastModified === source.file.lastModified;
  }
  let count = 0;
  for await (const [name, child] of source.handle.entries()) {
    const original = source.children.get(name);
    if (!original || !(await unchanged(original, child, signal))) return false;
    count++;
  }
  return count === source.children.size;
}

/** 浏览器目录没有通用原子移动操作。删除源之前重新核对所有条目，异常时保留副本。 */
async function relocateEntry(
  sourceParent: FileSystemDirectoryHandle,
  sourceName: string,
  destinationParent: FileSystemDirectoryHandle,
  destinationName: string,
  signal?: AbortSignal,
): Promise<FileSystemHandle> {
  assertEntryName(sourceName);
  assertEntryName(destinationName);
  await ensurePermission(sourceParent, 'readwrite');
  await ensurePermission(destinationParent, 'readwrite');
  const source = await findChildByName(sourceParent, sourceName);
  if (!source) throw new WorkspaceError('NOT_FOUND', `“${sourceName}”不存在。`);
  if (isDirectoryHandle(source) && (await source.resolve(destinationParent)) !== null)
    throw new WorkspaceError('INVALID_PATH', '不能移动到自身或其子目录。');
  await assertEntryDoesNotExist(destinationParent, destinationName);
  const snapshot = await snapshotEntry(source, { count: 0, bytes: 0, signal });
  try {
    const copy = await copySnapshot(snapshot, destinationParent, destinationName, signal);
    const current = await findChildByName(sourceParent, sourceName);
    if (!current || !(await unchanged(snapshot, current, signal)))
      throw new WorkspaceError(
        'OPERATION_FAILED',
        '原内容已发生变化，已停止移动。请检查目标副本。',
      );
    throwIfAborted(signal);
    await sourceParent.removeEntry(sourceName, { recursive: source.kind === 'directory' });
    return copy;
  } catch (error) {
    // 删除非空目录可能部分成功，不能再递归删除目标副本。
    throw new WorkspaceError('OPERATION_FAILED', '移动未完成，请刷新并检查原位置和目标副本。', {
      cause: error,
    });
  }
}

/**
 * File System Access API 尚无通用 rename；先完整复制，确认成功后再删除源条目。
 */
export async function renameEntry(
  parent: FileSystemDirectoryHandle,
  oldName: string,
  newName: string,
  signal?: AbortSignal,
): Promise<FileSystemHandle> {
  assertEntryName(oldName);
  assertEntryName(newName);

  if (oldName === newName) {
    const unchanged = await findChildByName(parent, oldName);
    if (!unchanged) {
      throw new WorkspaceError('NOT_FOUND', `“${oldName}”不存在。`);
    }
    return unchanged;
  }

  try {
    return await relocateEntry(parent, oldName, parent, newName, signal);
  } catch (error) {
    throw toWorkspaceError(error, `无法将“${oldName}”重命名为“${newName}”。`);
  }
}

/**
 * 将条目移动到另一个已授权的文件夹。调用方需阻止文件夹移动到自身或其子文件夹。
 */
export async function moveEntry(
  sourceParent: FileSystemDirectoryHandle,
  sourceName: string,
  destinationParent: FileSystemDirectoryHandle,
  signal?: AbortSignal,
): Promise<FileSystemHandle> {
  try {
    return await relocateEntry(sourceParent, sourceName, destinationParent, sourceName, signal);
  } catch (error) {
    throw toWorkspaceError(error, `无法移动“${sourceName}”。`);
  }
}
