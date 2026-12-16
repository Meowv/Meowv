import type { FileSession, LocalFile } from '@/domain/file';

export type FileReceiver = (session: Readonly<FileSession>) => void | Promise<void>;
export type SaveResult =
  { status: 'saved'; file: File; handle: FileSystemFileHandle } | { status: 'download' };
/** 读取只是候选快照。只有同步替换文档成功后，才能将它用于后续写入检查。 */
export interface FileRevision {
  readonly file: File;
  readonly acceptRevision: (replace: () => undefined) => void;
}
export interface FileActions {
  pick: () => Promise<void>;
  recent: () => void;
}
/** 由窗口宿主绑定到当前实例。receive 返回取消订阅函数。 */
export interface WindowFiles extends FileActions {
  canClose?: () => boolean | Promise<boolean>;
  receive: (receiver: FileReceiver) => () => void;
  open: (input: LocalFile) => Promise<void>;
  openWith: (input: LocalFile) => Promise<void>;
  drop: (event: DragEvent) => void;
  save: (session: FileSession, data: Blob) => Promise<SaveResult>;
  saveAs: (data: Blob, name: string) => Promise<SaveResult>;
  readRevision: (session: FileSession) => Promise<FileRevision>;
}
