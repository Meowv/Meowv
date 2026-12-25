import type { LegacyFormat, PackedFormat } from '@/domain/fileFormats';
import type { OfficePart } from '../office/office';

export interface PackedItem {
  index: number;
  filename: string;
  directory: boolean;
  encrypted: boolean;
  size: number;
}
export type SpecialTask =
  | { kind: 'list'; format: PackedFormat; file: File }
  | { kind: 'extract'; format: PackedFormat; file: File; index: number }
  | { kind: 'document'; format: LegacyFormat; file: File };
export type TaskResult = { list: PackedItem[]; extract: Blob; document: OfficePart[] };

export async function runTask<T extends SpecialTask>(
  task: T,
  signal: AbortSignal,
): Promise<TaskResult[T['kind']]> {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./special.worker.ts', import.meta.url), { type: 'module' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: () => void;
  try {
    return await new Promise<TaskResult[T['kind']]>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => reject(new RangeError()), 20000);
      worker.onerror = worker.onmessageerror = () => reject(new Error());
      worker.onmessage = ({ data }) => {
        if (data.error) reject(data.error === 'limit' ? new RangeError() : new Error());
        else resolve(data.value);
      };
      worker.postMessage(task);
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort!);
    worker.terminate();
  }
}
