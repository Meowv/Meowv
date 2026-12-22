import { flushPromises, mount } from '@vue/test-utils';
import { shallowRef } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { WindowFiles } from '@/contracts/files';
import EditorMenu from '@/shared/documents/EditorMenu.vue';
import MermaidApp from './MermaidApp.vue';

const mono = vi.hoisted(() => ({
  mountFailure: vi.fn<() => boolean>(),
  layout: vi.fn(),
  setPosition: vi.fn(),
  revealLineInCenter: vi.fn(),
  focus: vi.fn(),
}));

vi.mock('./monaco', () => ({
  createEditor(host: HTMLElement) {
    if (mono.mountFailure()) throw new Error('checker: temporary startup failure');
    const textarea = host.appendChild(document.createElement('textarea'));
    Object.defineProperties(host, {
      clientWidth: { get: () => (host.parentElement?.style.display === 'none' ? 0 : 600) },
      clientHeight: { get: () => (host.parentElement?.style.display === 'none' ? 0 : 200) },
    });
    return {
      ...mono,
      focus() {
        mono.focus();
        textarea.focus();
      },
      getModel: () => ({ getLineCount: () => 8 }),
      updateOptions() {},
      dispose() {},
    };
  },
}));

vi.mock('./visual/MermaidEditingSession', () => ({
  MermaidEditingSession: class {
    constructor(
      private readonly options: {
        onCodeChange: (source: string) => void;
        onRender: (result: { ok: boolean; empty: boolean; error: string }) => void;
      },
    ) {}
    async mount() {
      this.options.onCodeChange('flowchart TD\nA -->');
      await this.render();
    }
    async render() {
      this.options.onRender({ ok: false, empty: false, error: 'Parse error on line 4:' });
    }
    dispose() {}
  },
}));

vi.mock('@/core/files/documentStore', () => ({
  DocumentConflict: class extends Error {},
  documentStore: () => ({
    list: async () => [],
    write: async (doc: unknown) => doc,
  }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function open(width: number, expectedAction = '定位到源码') {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly notify: (entries: unknown[]) => void) {}
      observe() {
        this.notify([{ contentRect: { width } }]);
      }
      disconnect() {}
    },
  );
  const wrapper = mount(MermaidApp, {
    attachTo: document.body,
    props: {
      visible: true,
      files: { receive: () => () => {} } as unknown as WindowFiles,
    },
    global: {
      provide: {
        [BOOT_RESULT_KEY as symbol]: { scopeStorage: shallowRef({ keyOf: () => 'guest' }) },
      },
    },
  });
  try {
    await wrapper.get('.welcome .primary').trigger('click');
    await flushPromises();
    await vi.waitFor(() =>
      expect(wrapper.get('.app-content-state button').text()).toBe(expectedAction),
    );
    return wrapper;
  } catch (error) {
    wrapper.unmount();
    throw error;
  }
}

it('opens the hidden source pane, lays it out, and returns focus to the error line', async () => {
  const wrapper = await open(669);
  try {
    await wrapper.get('.flow-modes button:last-child').trigger('click');
    expect(wrapper.get('.source').isVisible()).toBe(false);

    mono.layout.mockImplementationOnce(() => expect(wrapper.get('.source').isVisible()).toBe(true));
    await wrapper.get('.app-content-state button').trigger('click');
    await flushPromises();

    expect(wrapper.get('.source').isVisible()).toBe(true);
    expect(wrapper.get('.preview').isVisible()).toBe(false);
    expect(mono.layout).toHaveBeenCalledOnce();
    expect(mono.setPosition).toHaveBeenCalledWith({ lineNumber: 4, column: 1 });
    expect(mono.revealLineInCenter).toHaveBeenCalledWith(4);
    expect(mono.focus).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(wrapper.get('.source textarea').element);
  } finally {
    wrapper.unmount();
  }
});

it('keeps both panes displayed at the split breakpoint', async () => {
  const wrapper = await open(670);
  try {
    await wrapper.get('.app-content-state button').trigger('click');
    await flushPromises();
    expect(wrapper.get('.source').isVisible()).toBe(true);
    const actions = wrapper.findAllComponents(EditorMenu).flatMap((menu) => menu.props('entries'));
    expect(actions.find((a) => a.id === 'export-mmd')?.disabled).toBe(false);
    expect(actions.find((a) => a.id === 'export-png')?.disabled).toBe(true);
    expect(wrapper.get('.preview').isVisible()).toBe(true);
    expect(mono.setPosition).toHaveBeenCalledWith({ lineNumber: 4, column: 1 });
    expect(document.activeElement).toBe(wrapper.get('.source textarea').element);
  } finally {
    wrapper.unmount();
  }
});

it('does not return focus to an editor hidden while the source pane updates', async () => {
  const wrapper = await open(600);
  try {
    await wrapper.get('.flow-modes button:last-child').trigger('click');
    const locating = wrapper.get('.app-content-state button').trigger('click');
    await wrapper.setProps({ visible: false });
    await locating;
    expect(mono.focus).not.toHaveBeenCalled();
    expect(mono.setPosition).not.toHaveBeenCalled();
  } finally {
    wrapper.unmount();
  }
});

it('disables runtime commands after startup failure and retries the same document', async () => {
  mono.mountFailure.mockReturnValueOnce(true);
  const wrapper = await open(600, '重新加载编辑器');
  try {
    const undo = () => wrapper.get('.mermaid-toolbar [aria-label="撤销"]');
    expect(undo().attributes('disabled')).toBeDefined();
    expect(wrapper.get('.doc-title').text()).toBe('未命名流程图');
    expect(wrapper.find('.source textarea').exists()).toBe(false);
    await wrapper.get('.app-content-state button').trigger('click');
    await vi.waitFor(() =>
      expect(wrapper.get('.app-content-state button').text()).toBe('定位到源码'),
    );
    expect(undo().attributes('disabled')).toBeDefined();
    expect(wrapper.get('.doc-title').text()).toBe('未命名流程图');
    expect(wrapper.find('.source textarea').exists()).toBe(true);
  } finally {
    wrapper.unmount();
  }
});
