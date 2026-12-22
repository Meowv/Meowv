import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, shallowRef, reactive, h } from 'vue';
import { expect, it, vi } from 'vitest';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { WindowFiles, FileReceiver } from '@/contracts/files';
import { useDocuments } from './useDocuments';
import type { LocalDocument } from '@/core/files/documentStore';
const rows = vi.hoisted(() => new Map<string, LocalDocument<string>>());
vi.mock('@/core/files/documentStore', () => ({
  DocumentConflict: class extends Error {},
  documentStore: () => ({
    list: async () => [],
    read: async (id: string) => rows.get(id),
    async write(doc: LocalDocument<string>, remove: boolean) {
      const info = {
        id: doc.id,
        title: doc.title,
        createdAt: doc.createdAt,
        updatedAt: Date.now(),
        revision: 'saved',
      };
      if (remove) rows.delete(doc.id);
      else rows.set(doc.id, { ...doc, ...info });
      return info;
    },
  }),
}));
vi.mock('@/shared/composables/useToast', () => ({ showToast: vi.fn() }));
it('keeps edits and checkpoint history separate across file handoffs and flushes before close', async () => {
  let receive!: FileReceiver;
  const files = {
    receive: (fn: FileReceiver) => {
      receive = fn;
      return () => {};
    },
    save: vi.fn(),
    saveAs: vi.fn(),
  } as unknown as WindowFiles;
  const props = reactive({ files, visible: true });
  let docs!: ReturnType<typeof useDocuments<string>>;
  const wrapper = mount(
    defineComponent({
      setup() {
        docs = useDocuments(
          props,
          'test',
          'mmd',
          async (file) => {
            if (!file.size) throw new Error();
            return file.text();
          },
          async (source) => new Blob([source]),
          2,
        );
        return () => h('div');
      },
    }),
    {
      global: {
        provide: {
          [BOOT_RESULT_KEY as symbol]: { scopeStorage: shallowRef({ keyOf: () => 'account' }) },
        },
      },
    },
  );
  await docs.add('first', 'A');
  const first = docs.current.value!.id;
  docs.change('edited');
  docs.checkpoint();
  docs.change('latest');
  const send = (text: string) =>
    receive({ file: new File([text], 'B.mmd'), signal: new AbortController().signal } as never);
  await expect(send('')).rejects.toMatchObject({ code: 'unsupported' });
  expect(docs.current.value?.id).toBe(first);
  await send('second');
  expect(rows.get(first)).toMatchObject({ content: 'latest', history: ['edited', 'first'] });
  const second = docs.current.value!;
  docs.change('hide me');
  props.visible = false;
  await flushPromises();
  expect(rows.get(second.id)?.content).toBe('hide me');
  expect(rows.get(second.id)?.history).toEqual(['second']);
  expect(rows.get(second.id)?.historyDates).toHaveLength(1);
  props.visible = true;
  const activation = docs.activation.value;
  await docs.select(second);
  expect(docs.activation.value).toBe(activation);
  rows.set(second.id, { ...second, revision: 'external', content: 'other tab' });
  await docs.select(second);
  expect(docs.activation.value).toBe(activation + 1);
  expect(docs.current.value?.content).toBe('other tab');
  docs.change('close me');
  expect(await files.canClose?.()).toBe(true);
  expect(rows.get(docs.current.value!.id)?.content).toBe('close me');
  expect(files.save).not.toHaveBeenCalled();
  wrapper.unmount();
  await flushPromises();
  expect(files.canClose).toBeUndefined();
});

it('自动写回仅针对明确开启的文件，切换、关闭与冲突不能落到新会话', async () => {
  let receive!: FileReceiver;
  let docs!: ReturnType<typeof useDocuments<string>>;
  const handle = { createWritable: vi.fn() };
  const save = vi
    .fn()
    .mockResolvedValue({ status: 'saved', handle, file: new File(['x'], 'a.mmd') });
  const files = {
    save,
    receive(fn: FileReceiver) {
      receive = fn;
      return () => {};
    },
  } as unknown as WindowFiles;
  const wrapper = mount(
    defineComponent({
      setup() {
        docs = useDocuments(
          { files, visible: true },
          'test',
          'mmd',
          async () => 'initial',
          async (text) => new Blob([text]),
        );
        return () => h('div');
      },
    }),
    {
      global: {
        provide: {
          [BOOT_RESULT_KEY as symbol]: { scopeStorage: shallowRef({ keyOf: () => 'local' }) },
        },
      },
    },
  );
  const open = () =>
    receive({
      file: new File(['x'], 'a.mmd'),
      handle,
      signal: new AbortController().signal,
    } as never);
  vi.useFakeTimers();
  try {
    await open();
    docs.change('off');
    await vi.advanceTimersByTimeAsync(2200);
    expect(save).not.toHaveBeenCalled();
    docs.autoWrite.value = true;
    docs.change('one');
    docs.change('two');
    docs.checkpoint();
    await vi.advanceTimersByTimeAsync(2200);
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0][2]).toBe('automatic');
    docs.change('switch');
    await open();
    expect(docs.autoWrite.value).toBe(false);
    await vi.advanceTimersByTimeAsync(2200);
    expect(save).toHaveBeenCalledOnce();
    docs.autoWrite.value = true;
    docs.change('cancel');
    docs.autoWrite.value = false;
    await vi.advanceTimersByTimeAsync(2200);
    expect(save).toHaveBeenCalledOnce();
    save.mockRejectedValueOnce(new DOMException('permission', 'NotAllowedError'));
    docs.autoWrite.value = true;
    docs.change('denied');
    await vi.advanceTimersByTimeAsync(2200);
    expect(docs.autoWrite.value).toBe(false);
    expect(rows.get(docs.current.value!.id)?.content).toBe('denied');
    docs.autoWrite.value = true;
    docs.change('close');
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(2200);
    expect(save).toHaveBeenCalledTimes(2);
  } finally {
    if (wrapper.exists()) wrapper.unmount();
    vi.useRealTimers();
  }
});
