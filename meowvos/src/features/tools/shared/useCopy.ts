import { ref } from 'vue';
export function useCopy() {
  const status = ref(''),
    fallback = ref('');
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      status.value = '已复制';
      fallback.value = '';
    } catch {
      fallback.value = value;
      status.value = '请手动复制';
    }
  }
  return { copy, status, fallback };
}
