import { withFileWrite } from './writeLock';
import type { SaveData, SaveResult } from '@/contracts/files';
import { FileFailure, fileFailure, type LocalFile } from '@/domain/file';

type PickerWindow = Window & {
  showOpenFilePicker?: (options: { multiple: boolean }) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
};
type PermissionOptions = { mode: 'read' | 'readwrite' };
type PermissionHandle = FileSystemFileHandle & {
  queryPermission?: (options: PermissionOptions) => Promise<PermissionState>;
  requestPermission?: (options: PermissionOptions) => Promise<PermissionState>;
};
type DropItem = DataTransferItem & {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
};

function check(signal?: AbortSignal) {
  if (signal?.aborted) throw new FileFailure('scope');
}
async function authorize(
  handle: PermissionHandle,
  mode: PermissionOptions['mode'],
  signal?: AbortSignal,
) {
  check(signal);
  if (handle.requestPermission && (await handle.queryPermission?.({ mode })) !== 'granted') {
    check(signal);
    if ((await handle.requestPermission({ mode })) !== 'granted')
      throw new FileFailure('permission');
  }
  check(signal);
}
export async function readHandle(handle: FileSystemFileHandle, signal?: AbortSignal) {
  try {
    await authorize(handle, 'read', signal);
    const file = await handle.getFile();
    check(signal);
    return file;
  } catch (error) {
    throw fileFailure(error);
  }
}

export type FileSelection = (LocalFile | FileFailure)[];
function inputFiles(multiple: boolean, signal?: AbortSignal): Promise<FileSelection> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    const finish = () => {
      signal?.removeEventListener('abort', finish);
      resolve(Array.from(input.files ?? [], (file) => ({ file, source: 'picker' })));
    };
    input.onchange = input.oncancel = finish;
    signal?.addEventListener('abort', finish, { once: true });
    input.click();
  });
}

export async function pickFiles(multiple = true, signal?: AbortSignal): Promise<FileSelection> {
  check(signal);
  const browser = window as PickerWindow;
  if (browser.isSecureContext !== false && browser.showOpenFilePicker) {
    try {
      const handles = await browser.showOpenFilePicker({ multiple });
      check(signal);
      return Promise.all(
        handles.map(async (handle): Promise<LocalFile | FileFailure> => {
          try {
            return { handle, file: await handle.getFile(), source: 'picker' };
          } catch (error) {
            return fileFailure(error);
          }
        }),
      );
    } catch (error) {
      if (fileFailure(error).code === 'cancelled') return [];
      check(signal);
    }
  }
  return inputFiles(multiple, signal);
}

/** 离开 drop 回调后浏览器会清空 DataTransfer，所有 item 都需在本轮取出。 */
export async function readDrop(data: DataTransfer): Promise<FileSelection> {
  const items = Array.from(data.items ?? []).filter((item) => item.kind === 'file');
  if (!items.length) return Array.from(data.files, (file) => ({ file, source: 'drop' }));
  return Promise.all(
    items.map(async (item: DropItem): Promise<LocalFile | FileFailure> => {
      let file: File | null = null;
      try {
        if (item.webkitGetAsEntry?.()?.isDirectory) return new FileFailure('directory');
        file = item.getAsFile();
        const handle = await item.getAsFileSystemHandle?.();
        if (handle?.kind === 'directory') return new FileFailure('directory');
        if (handle?.kind === 'file') {
          const entry = handle as FileSystemFileHandle;
          return { file: await entry.getFile(), handle: entry, source: 'drop' };
        }
      } catch (error) {
        if (!file) return fileFailure(error);
      }
      return file ? { file, source: 'drop' } : new FileFailure('read');
    }),
  );
}

export function safeName(name: string) {
  const clean = Array.from(name, (c) =>
    c.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(c) ? '_' : c,
  )
    .join('')
    .trim()
    .replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(clean)
    ? '_' + clean
    : clean || 'document';
}

function download(data: Blob, name: string): SaveResult {
  const url = URL.createObjectURL(data);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName(name);
    link.click();
    return { status: 'download' };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function commit(
  handle: FileSystemFileHandle,
  data: Blob,
  signal?: AbortSignal,
  base?: File,
): Promise<SaveResult> {
  const write = async (): Promise<SaveResult> => {
    check(signal);
    if (base) {
      const current = await handle.getFile();
      if (current.lastModified !== base.lastModified || current.size !== base.size)
        throw new FileFailure('conflict');
    }
    check(signal);
    const stream = await handle.createWritable();
    try {
      check(signal);
      await stream.write(data);
      check(signal);
      await stream.close();
    } catch (error) {
      try {
        await stream.abort();
      } catch {
        /* 已关闭的流无法中止。 */
      }
      throw error;
    }
    const file = await handle.getFile();
    check(signal);
    return { status: 'saved', handle, file };
  };
  // 句柄不暴露绝对路径，统一排队以覆盖跨账号、跨标签页打开同一磁盘文件的情况。
  return withFileWrite(write, signal);
}

export function hasSaveFilePicker(browser = window as PickerWindow) {
  return browser.isSecureContext !== false && typeof browser.showSaveFilePicker === 'function';
}

export async function saveAs(
  data: SaveData,
  name: string,
  signal?: AbortSignal,
): Promise<SaveResult> {
  check(signal);
  const browser = window as PickerWindow;
  try {
    if (!hasSaveFilePicker(browser)) {
      const blob = typeof data === 'function' ? await data(name) : data;
      check(signal);
      return download(blob, name);
    }
    const handle = await browser.showSaveFilePicker!({ suggestedName: safeName(name) });
    check(signal);
    const blob = typeof data === 'function' ? await data(handle.name) : data;
    return await commit(handle, blob, signal);
  } catch (error) {
    check(signal);
    throw fileFailure(error, 'write');
  }
}

export async function saveFile(
  input: LocalFile,
  data: Blob,
  options: { overwrite?: boolean; signal?: AbortSignal; automatic?: boolean } = {},
): Promise<SaveResult> {
  const { handle, file } = input;
  const { signal, overwrite } = options;
  try {
    check(signal);
    if (options.automatic) {
      if (
        !handle?.createWritable ||
        (await (handle as PermissionHandle).queryPermission?.({ mode: 'readwrite' })) !== 'granted'
      )
        throw new FileFailure('permission');
      return await commit(handle, data, signal, file);
    }
    if (!handle?.createWritable) return download(data, file.name);
    await authorize(handle, 'readwrite', signal);
    return await commit(handle, data, signal, overwrite ? undefined : file);
  } catch (error) {
    check(signal);
    throw fileFailure(error, 'write');
  }
}
