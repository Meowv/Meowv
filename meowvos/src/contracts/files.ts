import type { FileSession, LocalFile } from '@/domain/file';

export type FileReceiver = (session: Readonly<FileSession>) => void | Promise<void>;
export type SaveResult =
  { status: 'saved'; file: File; handle: FileSystemFileHandle } | { status: 'download' };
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
  reload: (session: FileSession) => Promise<File>;
}
