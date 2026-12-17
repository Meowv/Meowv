import { hasSaveFilePicker } from '@/core/files/browser';
import type { FileSession } from '@/domain/file';

const writeBack = { label: 'documents.save', as: false };
const pickFile = { label: 'documents.saveAs', as: true };

export function documentSaveActions(session?: FileSession) {
  const canChooseFile = hasSaveFilePicker();
  const writable = typeof session?.handle?.createWritable === 'function';
  const download = { label: 'documents.downloadCopy', as: !session || writable };
  if (writable) return [writeBack, canChooseFile ? pickFile : download];
  if (session && canChooseFile) return [download, pickFile];
  return [canChooseFile ? pickFile : download];
}
