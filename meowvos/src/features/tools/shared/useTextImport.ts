import { onScopeDispose, watch } from 'vue';
import {
  confirmToast,
  dismissToastKey,
  overlaysLocked,
  showToast,
} from '@/shared/composables/useToast';

let serial = 0;
export function useTextImport(
  text: () => string,
  shown: () => boolean | undefined,
  apply: (raw: string, file: File) => void,
) {
  const key = 'tool-import:' + ++serial;
  let generation = 0;
  function invalidate() {
    generation++;
    dismissToastKey(key);
  }
  watch([text, shown, overlaysLocked], invalidate, { flush: 'sync' });
  onScopeDispose(invalidate);
  return async ([file]: File[]) => {
    if (!file || overlaysLocked.value) return false;
    invalidate();
    const current = generation;
    if (file.size > 4 * 1024 ** 2) {
      showToast('文本文件超过 4 MiB 上限', { kind: 'error', key: key + ':error' });
      return false;
    }
    try {
      const raw = await file.text();
      if (current !== generation || shown() === false) return true;
      if (
        text() &&
        !(await confirmToast({
          message: '要用文件内容替换当前草稿吗？',
          confirmLabel: '替换草稿',
          key,
        }))
      )
        return true;
      if (current === generation) apply(raw, file);
      return true;
    } catch {
      if (current !== generation) return true;
      showToast('读取文件失败，已保留原文。', { kind: 'error', key: key + ':error' });
      return false;
    }
  };
}
