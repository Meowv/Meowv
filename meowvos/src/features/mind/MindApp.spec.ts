import { flushPromises, mount } from '@vue/test-utils';
import { shallowRef } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { WindowFiles } from '@/contracts/files';
import { DEFAULT_MIND_SETTINGS } from './types';
import type { MapContent } from './documents';
import type { LocalDocument } from '@/core/files/documentStore';
import type { VisualMindEditorAdapter } from './adapters/VisualMindEditorAdapter';
import MindApp from './MindApp.vue';

const fake = vi.hoisted(() => ({
  mount: vi.fn<VisualMindEditorAdapter['mount']>(),
  dispose: vi.fn(),
  addSibling: vi.fn(),
  outline: vi.fn().mockResolvedValue(undefined),
  rows: new Map<string, LocalDocument<MapContent>>(),
}));
vi.mock('./adapters/VisualMindEditorAdapter', () => ({
  VisualMindEditorAdapter: class {
    mount = fake.mount;
    dispose = fake.dispose;
    addSibling = fake.addSibling;
    center() {}
  },
}));
vi.mock('./adapters/MarkmapAdapter', () => ({
  MarkmapAdapter: class {
    mount = fake.outline;
    dispose = vi.fn();
  },
}));
vi.mock('@/core/files/documentStore', () => ({
  DocumentConflict: class extends Error {},
  documentStore: () => ({
    list: async () => [...fake.rows.values()],
    async write(doc: LocalDocument<MapContent>) {
      fake.rows.set(doc.id, doc);
      return doc;
    },
  }),
}));

function setup() {
  fake.mount.mockImplementation((_host, data, _direction, _theme, callbacks) => {
    callbacks.onSelect(data.nodeData);
  });
  const drop = vi.fn();
  const wrapper = mount(MindApp, {
    props: { visible: true, files: { receive: () => () => {}, drop } as unknown as WindowFiles },
    global: {
      provide: {
        [BOOT_RESULT_KEY as symbol]: { scopeStorage: shallowRef({ keyOf: () => 'guest' }) },
      },
    },
  });
  const button = (label: string) =>
    wrapper
      .findAll('button')
      .find((x) => x.text() === label || x.attributes('aria-label') === label)!;
  return { wrapper, button, drop };
}
afterEach(() => {
  fake.rows.clear();
  vi.clearAllMocks();
});

it('recovers a failed editor in the same document, with truthful root sibling controls', async () => {
  const { wrapper, button } = setup();
  fake.mount.mockImplementationOnce(() => {
    throw new Error('temporary failure');
  });
  try {
    await wrapper.get('.welcome .primary').trigger('click');
    await vi.waitFor(() => expect(button('重新加载编辑器')).toBeDefined());
    expect(button('同级').attributes('disabled')).toBeDefined();
    expect(button('撤销').attributes('disabled')).toBeDefined();
    await button('重新加载编辑器').trigger('click');
    await vi.waitFor(() => expect(button('＋ 分支')).toBeDefined());
    expect(fake.rows.size).toBe(1);
    expect(button('同级').attributes('disabled')).toBeDefined();
    expect(button('撤销').attributes('disabled')).toBeDefined();

    const [_, visual, _direction, _theme, notify] = fake.mount.mock.lastCall!;
    notify.onHistory?.(true, false);
    notify.onSelect({ id: 'child', topic: '子一', parent: visual.nodeData });
    await flushPromises();
    expect(button('撤销').attributes('disabled')).toBeUndefined();
    expect(button('同级').attributes('disabled')).toBeUndefined();
    await button('同级').trigger('click');
    expect(fake.addSibling).toHaveBeenCalledOnce();
  } finally {
    wrapper.unmount();
  }
});

it('drops a recognized JSON as an unbound copy, rejects ordinary JSON and lets other files through', async () => {
  const { wrapper, drop } = setup();
  function send(target: Element, file: File) {
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
    target.dispatchEvent(event);
    return event;
  }
  try {
    const good = new File(
      [
        JSON.stringify({
          schemaVersion: 1,
          title: '内部样例',
          type: 'visual',
          visualData: { nodeData: { id: 'r', topic: '根' } },
          settings: DEFAULT_MIND_SETTINGS,
        }),
      ],
      '导入副本.json',
    );
    send(wrapper.get('.welcome').element, good);
    await vi.waitFor(() => expect(wrapper.get('.doc-title').text()).toBe('导入副本'));
    expect(drop).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('保存到原文件');

    send(wrapper.get('.doc-window').element, new File(['{}'], '普通文件.json'));
    await flushPromises();
    expect(fake.rows.size).toBe(1);
    expect(drop).not.toHaveBeenCalled();
    expect(wrapper.get('.doc-title').text()).toBe('导入副本');

    send(wrapper.get('.doc-window').element, new File(['test'], 'workspace.mind'));
    expect(drop).toHaveBeenCalledOnce();
  } finally {
    wrapper.unmount();
  }
});

it('updates an already mounted outline without a startup banner shifting the source editor', async () => {
  const { wrapper, button } = setup();
  try {
    await button('新建大纲').trigger('click');
    await vi.waitFor(() =>
      expect(wrapper.get('.app-content-state').attributes('data-kind')).toBe('loading'),
    );
    await vi.waitFor(() => expect(fake.outline).toHaveBeenCalledOnce());
    expect(wrapper.find('.app-content-state').exists()).toBe(false);
    await wrapper.get('textarea').setValue('# 大纲\n\n- 草稿');
    expect(wrapper.find('.app-content-state').exists()).toBe(false);
    expect(wrapper.get('.markmap').attributes('aria-busy')).toBe('true');
    await vi.waitFor(() => expect(fake.outline).toHaveBeenCalledTimes(2));
    expect(wrapper.get('.markmap').attributes('aria-busy')).toBeUndefined();
  } finally {
    wrapper.unmount();
  }
});
