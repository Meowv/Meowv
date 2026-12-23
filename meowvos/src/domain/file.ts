export const PREVIEW_BATCH_LIMIT = 20;

export interface FileAssociation {
  extensions: readonly string[];
  mimeTypes?: readonly string[];
  operations: readonly ('read' | 'edit')[];
  defaultPriority?: number;
  /** 未指定默认应用时，这些后缀交由只读预览打开。 */
  previewByDefault?: readonly string[];
  /** 预览不是专用格式声明，文件调度单独考虑。 */
  role?: 'preview';
}
export interface FileHandler extends FileAssociation {
  appId: string;
  windowId: string;
  instanceId?: (documentId?: string) => string | undefined;
}
export interface LocalFile {
  file: File;
  handle?: FileSystemFileHandle;
  source: 'picker' | 'drop' | 'recent' | 'app';
}
export interface FileTarget {
  appId: string;
  instanceId: string;
  scopeKey: string;
}
export interface FileSession extends LocalFile, FileTarget {
  id: string;
  createdAt: number;
  signal: AbortSignal;
}
export interface RecentFile extends Omit<LocalFile, 'file'> {
  id: string;
  name: string;
  size: number;
  type: string;
  lastModified: number;
  lastOpenedAt: number;
  appId: string;
}

export type FileErrorCode =
  | 'cancelled'
  | 'permission'
  | 'missing'
  | 'unsupported'
  | 'unavailable'
  | 'previewLimit'
  | 'read'
  | 'write'
  | 'quota'
  | 'scope'
  | 'expired'
  | 'conflict'
  | 'directory'
  | 'load'
  | 'mismatch';
export class FileFailure extends Error {
  constructor(
    readonly code: FileErrorCode,
    /** 接收应用已就地展示内容相关的失败；批量操作仍需汇总。 */
    readonly presented = false,
  ) {
    super(code);
  }
}
export function fileFailure(reason: unknown, fallback: FileErrorCode = 'read'): FileFailure {
  if (reason instanceof FileFailure) return reason;
  const codes: Record<string, FileErrorCode> = {
    AbortError: 'cancelled',
    NotAllowedError: 'permission',
    SecurityError: 'permission',
    NoModificationAllowedError: 'permission',
    NotFoundError: 'missing',
    QuotaExceededError: 'quota',
  };
  return new FileFailure(
    reason instanceof Error || reason instanceof DOMException
      ? (codes[reason.name] ?? fallback)
      : fallback,
  );
}
