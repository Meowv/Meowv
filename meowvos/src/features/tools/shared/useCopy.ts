import { ref, nextTick } from 'vue';
export function useCopy() {
  const status = ref(''),
    fallback = ref(''),
    manual = ref<HTMLInputElement | HTMLTextAreaElement>();
  let version = 0;
  function reset() {
    version++;
    status.value = '';
    fallback.value = '';
  }
  async function copy(value: string) {
    reset();
    const current = version;
    try {
      await navigator.clipboard.writeText(value);
      if (current !== version) return false;
      status.value = '已复制';
      return true;
    } catch {
      if (current !== version) return false;
      fallback.value = value;
      status.value = value ? '请手动复制' : '复制失败';
      await nextTick();
      if (current === version) {
        manual.value?.focus();
        manual.value?.select();
      }
      return false;
    }
  }
  return { copy, status, fallback, manual, reset };
}
