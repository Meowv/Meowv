import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import PdfPreview from './PdfPreview.vue';
import { flattenOutline, drawPdfPage, printPdf } from './pdfTools';

const mocks = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock('pdfjs-dist', () => ({
  getDocument: mocks.getDocument,
  GlobalWorkerOptions: {},
  AnnotationMode: { DISABLE: 0 },
  AnnotationEditorType: { DISABLE: -1 },
  PasswordResponses: { INCORRECT_PASSWORD: 2 },
}));
vi.mock('pdfjs-dist/web/pdf_viewer.mjs', () => ({
  EventBus: class extends EventTarget {
    on(name: string, fn: (data: unknown) => void) {
      this.addEventListener(name, (e) => fn((e as CustomEvent).detail));
    }
    dispatch(name: string, detail: unknown) {
      this.dispatchEvent(new CustomEvent(name, { detail }));
    }
  },
  PDFLinkService: class {
    setViewer() {}
    setDocument() {}
    goToDestination() {}
  },
  PDFFindController: class {},
  ScrollMode: { PAGE: 3, VERTICAL: 0 },
  PDFViewer: class {
    constructor(
      private options: { eventBus: { dispatch: (name: string, data?: unknown) => void } },
    ) {}
    setDocument() {
      this.options.eventBus.dispatch('pagesinit');
    }
    set currentPageNumber(pageNumber: number) {
      this.options.eventBus.dispatch('pagechanging', { pageNumber });
    }
  },
}));

it('prompts again without retaining a password and destroys the pending worker on close', async () => {
  const task = {
    promise: new Promise(() => {}),
    destroy: vi.fn(async () => {}),
    onPassword: vi.fn(),
  };
  mocks.getDocument.mockReturnValueOnce(task);
  const view = mount(PdfPreview, { props: { file: new File(['demo'], 'locked.pdf') } });
  await vi.waitFor(() => expect(mocks.getDocument).toHaveBeenCalled());
  expect(mocks.getDocument.mock.calls[0][0]).toMatchObject({ enableXfa: false, useWasm: false });
  const reply = vi.fn();
  task.onPassword(reply, 1);
  await view.vm.$nextTick();
  await view.get('input').setValue('example');
  await view.get('form').trigger('submit');
  expect(reply).toHaveBeenCalledWith('example');
  task.onPassword(reply, 2);
  await view.vm.$nextTick();
  expect(view.get('input').element.value).toBe('');
  expect(view.text()).toContain('密码错误');
  view.unmount();
  expect(task.destroy).toHaveBeenCalledOnce();
  expect(view.emitted('ready')).toBeUndefined();
});
it('does not record corrupt documents as ready', async () => {
  mocks.getDocument.mockImplementationOnce(() => ({
    promise: Promise.reject(new Error('broken')),
    destroy: async () => {},
  }));
  const view = mount(PdfPreview, { props: { file: new File(['broken'], 'x.pdf') } });
  await vi.waitFor(() => expect(view.emitted('failed')).toHaveLength(1));
  expect(view.emitted('ready')).toBeUndefined();
  view.unmount();
});
it('keeps nested internal destinations while dropping external outline URLs', () => {
  const items = [
    {
      title: 'A',
      dest: 'intro',
      items: [{ title: 'B', url: 'https://example.org', dest: null, items: [] }],
    },
  ] as Awaited<ReturnType<PDFDocumentProxy['getOutline']>>;
  expect(flattenOutline(items)).toEqual([
    { title: 'A', dest: 'intro', depth: 0 },
    { title: 'B', dest: null, depth: 1 },
  ]);
});
it('bounds thumbnail work and cancels a pending render', async () => {
  const ctrl = new AbortController();
  const cancel = vi.fn();
  const canvas = document.createElement('canvas');
  const doc = {
    getPage: async () => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: 400 * scale, height: 800 * scale }),
      render: () => ({ cancel, promise: Promise.resolve().then(() => ctrl.abort()) }),
    }),
  } as unknown as PDFDocumentProxy;
  await drawPdfPage(doc, 1, canvas, 160, ctrl.signal);
  expect([canvas.width, canvas.height]).toEqual([80, 160]);
  expect(cancel).toHaveBeenCalledOnce();
});
it('rejects unbounded print jobs before rendering', async () => {
  const getPage = vi.fn();
  const doc = { numPages: 100, getPage } as unknown as PDFDocumentProxy;
  for (const [first, last] of [
    [1, 33],
    [0, 2],
    [10, 9],
    [100, 101],
    [1.5, 2],
  ])
    await expect(printPdf(doc, first, last, new AbortController().signal)).rejects.toThrow(
      RangeError,
    );
  expect(getPage).not.toHaveBeenCalled();
});

it('turns single pages at scroll boundaries and closes only an overlay outline', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  mocks.getDocument.mockReturnValueOnce({
    promise: Promise.resolve({
      numPages: 3,
      getPage: async () => ({}),
      getOutline: async () => [{ title: 'Chapter', dest: 'chapter' }],
    }),
    destroy: async () => {},
  });
  const view = mount(PdfPreview, {
    attachTo: document.body,
    props: { file: new File(['demo'], 'sample.pdf') },
  });
  try {
    const button = (title: string) => view.findAll('button').find((b) => b.text() === title)!;
    await vi.waitFor(() => expect(button('目录')).toBeDefined());
    expect(view.get('select').element.value).toBe('page-fit');
    const area = view.get<HTMLElement>('.pdf-scroll');
    const page = () => view.get<HTMLInputElement>('.page-input').element.value;
    Object.defineProperties(area.element, {
      scrollHeight: { value: 900 },
      clientHeight: { value: 300 },
    });
    area.element.scrollTop = 600;
    await area.trigger('keydown', { key: 'PageDown' });
    expect(page()).toBe('1');
    await button('单页').trigger('click');
    area.element.scrollTop = 200;
    await area.trigger('keydown', { key: 'PageDown' });
    expect(page()).toBe('1');
    area.element.scrollTop = 600;
    await area.trigger('keydown', { key: 'PageDown' });
    expect(page()).toBe('2');
    area.element.scrollTop = 0;
    await area.trigger('keydown', { key: 'PageUp' });
    expect(page()).toBe('1');
    await button('目录').trigger('click');
    await button('Chapter').trigger('click');
    expect(view.find('.outline').exists()).toBe(true);
    view.get<HTMLElement>('.outline').element.style.position = 'absolute';
    await button('Chapter').trigger('click');
    expect(view.find('.outline').exists()).toBe(false);
    expect(document.activeElement).toBe(area.element);
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});
