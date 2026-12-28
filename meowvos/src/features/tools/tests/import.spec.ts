import { it, expect, vi, afterEach } from 'vitest';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import { useCopy } from '../shared/useCopy';
afterEach(() => {
  clearToasts();
  vi.unstubAllGlobals();
});
it('reports clipboard failure and clears fallback on success', async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const { copy, status, fallback } = useCopy();
  expect(await copy('内容')).toBe(false);
  expect(status.value).toBe('请手动复制');
  expect(fallback.value).toBe('内容');
  expect(await copy('更新')).toBe(true);
  expect(fallback.value).toBe('');
});
