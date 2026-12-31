import { defaultT } from '@/i18n';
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
      showToast(defaultT('tools.textFileExceeds4Mib'), { kind: 'error', key: key + ':error' });
      return false;
    }
    try {
      const raw = await file.text();
      if (current !== generation || shown() === false) return true;
      if (
        text() &&
        !(await confirmToast({
          message: defaultT('tools.replaceTheCurrentDraftWithFile'),
          confirmLabel: defaultT('tools.replaceDraft'),
          key,
        }))
      )
        return true;
      if (current === generation) apply(raw, file);
      return true;
    } catch {
      if (current !== generation) return true;
      showToast(defaultT('tools.readFailedKeptTheOriginalText'), {
        kind: 'error',
        key: key + ':error',
      });
      return false;
    }
  };
}
