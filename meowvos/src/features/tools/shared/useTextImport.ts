import { onScopeDispose, watch, type Ref } from 'vue';
import { confirmToast, dismissToastKey, overlaysLocked } from '@/shared/composables/useToast';

let serial = 0;
export function useTextImport(
  text: () => string,
  shown: () => boolean | undefined,
  error: Ref<string>,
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
    error.value = '';
    if (file.size > 4 * 1024 ** 2) {
      error.value = '文本文件超过 4 MiB 上限';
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
      error.value = '读取文件失败，已保留原文。';
      return false;
    }
  };
}
