import type { FileSession, LocalFile } from '@/domain/file';

export type FileReceiver = (session: Readonly<FileSession>) => void | Promise<void>;
export type SaveData = Blob | ((name: string) => Promise<Blob>);
export type SaveResult =
  { status: 'saved'; file: File; handle: FileSystemFileHandle } | { status: 'download' };
/** 读取只是候选快照。只有同步替换文档成功后，才能将它用于后续写入检查。 */
export interface FileRevision {
  readonly file: File;
  readonly acceptRevision: (replace: () => undefined) => void;
}
/** 副本只含供菜单显示的元数据；文件句柄始终由文件中心保存和验证。 */
export interface RecentFileItem {
  id: string;
  name: string;
  appId: string;
  lastOpenedAt: number;
  size: number;
  canReopen: boolean;
}
export type RecentFileOpenResult = 'opened' | 'cancelled' | 'reselect' | 'failed';
export interface RecentFileChange {
  count: number;
  /** 只合并本次删除产生的差量；不会覆盖之后打开的文件。 */
  undo: () => Promise<number>;
}
export interface RecentFileActions {
  /** 同一文件中心内的最近记录发生变化后刷新已打开的列表。 */
  readonly revision?: number;
  list: () => Promise<RecentFileItem[]>;
  open: (id: string, isCurrent?: () => boolean) => Promise<RecentFileOpenResult>;
  remove: (id: string, isCurrent?: () => boolean) => Promise<RecentFileChange>;
  clear: (isCurrent?: () => boolean) => Promise<RecentFileChange>;
}
export interface FileActions {
  pick: () => Promise<void>;
  pickWith?: () => Promise<void>;
  recentFiles?: RecentFileActions;
}
export interface PreviewSource {
  readonly id: string;
  readonly file: File;
  readonly signal: AbortSignal;
  readonly batchKey?: string;
  /** 只有当前项真正解码/读取就绪时才调用；仅文件信息不登记。 */
  readonly markReady: () => void;
  readonly dedicated?: {
    readonly label: string;
    readonly open: (isCurrent?: () => boolean) => Promise<void>;
  };
}
export interface PreviewWindowFiles extends FileActions {
  receive: (receiver: (source: PreviewSource) => void) => () => void;
  drop: (event: DragEvent) => void;
}
/** 由窗口宿主绑定到当前实例。receive 返回取消订阅函数。 */
export interface WindowFiles extends FileActions {
  canClose?: () => boolean | Promise<boolean>;
  receive: (receiver: FileReceiver) => () => void;
  open: (input: LocalFile) => Promise<void>;
  openWith: (
    input: LocalFile | Promise<LocalFile | undefined>,
    mode?: 'choose' | 'prefer',
  ) => Promise<void>;
  readonly preview?: PreviewWindowFiles;
  drop: (event: DragEvent) => void;
  save: (session: FileSession, data: SaveData, mode?: 'automatic') => Promise<SaveResult>;
  saveAs: (data: SaveData, name: string) => Promise<SaveResult>;
  readRevision: (session: FileSession) => Promise<FileRevision>;
}
