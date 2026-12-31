import { defaultT } from '@/i18n';
import { ref, computed, nextTick } from 'vue';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
const COPY_ERROR_KEY = 'tools-copy-error';
export function useCopy() {
  const statusKey = ref(''),
    status = computed(() => (statusKey.value ? defaultT(statusKey.value) : '')),
    copied = computed(() => statusKey.value === 'common.copied'),
    fallback = ref(''),
    manual = ref<HTMLInputElement | HTMLTextAreaElement>();
  let version = 0;
  function reset() {
    version++;
    statusKey.value = '';
    fallback.value = '';
  }
  async function copy(value: string) {
    reset();
    const current = version;
    try {
      await navigator.clipboard.writeText(value);
      if (current !== version) return false;
      dismissToastKey(COPY_ERROR_KEY);
      statusKey.value = 'common.copied';
      return true;
    } catch {
      if (current !== version) return false;
      fallback.value = value;
      statusKey.value = value ? 'tools.copyManually' : 'common.copyFailed';
      showToast(status.value, { kind: 'error', key: COPY_ERROR_KEY });
      await nextTick();
      if (current === version) {
        manual.value?.focus();
        manual.value?.select();
      }
      return false;
    }
  }
  return { copy, copied, status, fallback, manual, reset };
}
