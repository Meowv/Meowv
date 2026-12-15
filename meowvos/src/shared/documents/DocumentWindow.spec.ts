import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import { expect, it, vi } from 'vitest';
import type { WindowFiles } from '@/contracts/files';
import { useDocuments } from './useDocuments';
import DocumentWindow from './DocumentWindow.vue';

it('keeps the narrow welcome page accessible, even after deleting the last document', async () => {
  let resize!: (width: number) => void;
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: (items: unknown[]) => void) {
        resize = (width) => callback([{ contentRect: { width } }]);
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const files = { receive: () => () => {} } as unknown as WindowFiles;
  let docs!: ReturnType<typeof useDocuments<string>>;
  const view = mount(
    defineComponent({
      setup() {
        docs = useDocuments(
          { files, visible: true },
          'whiteboard',
          'excalidraw',
          async () => '',
          async () => new Blob(),
        );
        return () => h(DocumentWindow<string>, { docs, files, name: '白板', icon: 'whiteboard' });
      },
    }),
  );
  try {
    await nextTick();
    resize(1080);
    await nextTick();
    expect(view.find('aside').exists()).toBe(true);
    resize(412);
    await nextTick();
    expect(view.find('aside').exists()).toBe(false);
    await view.get('[aria-label="文档列表"]').trigger('click');
    expect(view.find('aside').exists()).toBe(true);
    await view.get('.dismiss').trigger('click');
    expect(view.find('aside').exists()).toBe(false);
    docs.current.value = {
      id: 'sample',
      title: '文档',
      content: '',
      createdAt: 1,
      updatedAt: 1,
      revision: 'a',
    };
    await view.get('[aria-label="文档列表"]').trigger('click');
    vi.stubGlobal('confirm', () => true);
    await docs.remove();
    expect(docs.current.value).toBeUndefined();
    await nextTick();
    expect(view.find('aside').exists()).toBe(false);
    expect(view.get('.welcome .primary').text()).toBe('新建白板');
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
  expect(disconnect).toHaveBeenCalled();
});
