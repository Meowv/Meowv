import { it, expect, vi, afterEach } from 'vitest';
import { effectScope, ref } from 'vue';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import { useTextImport } from '../shared/useTextImport';
import { useCopy } from '../shared/useCopy';
import { sanitize } from '../session/usage';
afterEach(() => {
  clearToasts();
  vi.unstubAllGlobals();
});
function setup() {
  const scope = effectScope(),
    text = ref(''),
    error = ref(''),
    shown = ref(true);
  const read = scope.run(() =>
    useTextImport(
      () => text.value,
      () => shown.value,
      error,
      (raw) => {
        text.value = raw;
      },
    ),
  )!;
  let done!: (s: string) => void;
  const slow = new File([], 'slow');
  vi.spyOn(slow, 'text').mockImplementation(
    () =>
      new Promise((resolve) => {
        done = resolve;
      }),
  );
  return { scope, text, error, shown, read, slow, finish: () => done('旧内容') };
}
it('only accepts the latest file and preserves edits during reads', async () => {
  const { scope, text, read, slow, finish } = setup();
  const first = read([slow]);
  await read([new File(['最新'], 'fast')]);
  finish();
  await first;
  expect(text.value).toBe('最新');
  const second = read([slow]);
  text.value = '编辑中';
  finish();
  await second;
  expect(text.value).toBe('编辑中');
  expect(toastItems.value).toHaveLength(0);
  scope.stop();
});
it('invalidates a pending replacement on a tool switch', async () => {
  const { scope, text, read, shown } = setup();
  text.value = '草稿';
  const pending = read([new File(['替换'], 'fast')]);
  await vi.waitFor(() => expect(toastItems.value).toHaveLength(1));
  shown.value = false;
  await pending;
  expect(text.value).toBe('草稿');
  scope.stop();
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
it('normalizes saved labels to scoped action ids and deduplicates', () => {
  expect(
    sanitize({
      favorites: ['image:图片压缩', 'image:compress', 'pdf:删除 PDF 页面'],
      recent: [{ toolId: 'json', actionId: '格式化', lastUsedAt: 1 }],
    }),
  ).toEqual({
    favorites: ['image:compress', 'pdf:delete'],
    recent: [{ toolId: 'json', actionId: 'format', lastUsedAt: 1 }],
  });
});
