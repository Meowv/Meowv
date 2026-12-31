import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { reactive } from 'vue';
import EncodingConverter from '../modules/encoding-converter/index.vue';
import ZhConverter from '../modules/simplified-traditional-converter/index.vue';
import ColorPicker from '../modules/color-picker/index.vue';
import QrCode from '../modules/qr-code/index.vue';
import ImageTool from '../modules/image/index.vue';
import ImportFiles from '../components/ImportFiles.vue';
import FileDrop from '../components/FileDrop.vue';
import { buildPdf } from '../modules/pdf/pages';
import { PDFDocument } from 'pdf-lib';
import { clearToasts, toastItems } from '@/shared/composables/useToast';

vi.mock('jsqr', () => ({
  default: vi.fn(() => ({ data: 'decoded-qr-content' })),
}));

const TINY_PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
);

function makeContextMock(canvasEl: HTMLCanvasElement) {
  const base: Record<string, unknown> = {
    canvas: canvasEl,
    measureText: (text: string) => ({ width: String(text).length * 12 }),
    getImageData: () => ({
      data: new Uint8ClampedArray(Math.max(4, canvasEl.width * canvasEl.height * 4)),
    }),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return () => {};
    },
    set(target, prop, value) {
      target[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return makeContextMock(this);
  });
  let counter = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
    () => 'data:image/png;base64,MOCK' + ++counter,
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb, type) {
    cb(new Blob([TINY_PNG], { type: type || 'image/png' }));
  });
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 120, height: 120, close: vi.fn() })),
  );
  URL.createObjectURL = vi.fn(() => 'blob:mock-' + Math.random());
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  clearToasts();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('lightweight tool interaction regressions', () => {
  it('encoding swap feeds result back and reverses direction', async () => {
    const draft = reactive<Record<string, string>>({});
    const wrapper = mount(EncodingConverter, { props: { draft } });
    await wrapper.get('textarea').setValue('你好');
    expect((wrapper.findAll('textarea')[1]!.element as HTMLTextAreaElement).value).toBe('5L2g5aW9');
    await wrapper.get('button[aria-label="交换并反转方向"]').trigger('click');
    expect(draft.dir).toBe('decode');
    expect(draft.text).toBe('5L2g5aW9');
    expect((wrapper.findAll('textarea')[1]!.element as HTMLTextAreaElement).value).toBe('你好');
    wrapper.unmount();
  });

  it('reports decode errors with global toast instead of inline alerts', async () => {
    const draft = reactive<Record<string, string>>({});
    const wrapper = mount(EncodingConverter, { props: { draft } });
    await wrapper.get('textarea').setValue('!!!');
    // 切到 Base64 解码产生非法字符错误
    await wrapper
      .findAll('button')
      .filter((b) => b.text() === '解码')[0]!
      .trigger('click');
    await vi.waitFor(() => expect(toastItems.value.some((t) => t.kind === 'error')).toBe(true));
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.find('.tool-statusbar').exists()).toBe(false);
    // 输入恢复有效后自动撤掉对应提示
    await wrapper.get('textarea').setValue('5L2g5aW9');
    expect(toastItems.value.some((t) => t.key === 'tools-encoding-error')).toBe(false);
    wrapper.unmount();
  });

  it('simplified-traditional highlight aligns code points after emoji', async () => {
    const draft = reactive<Record<string, string>>({});
    const wrapper = mount(ZhConverter, { props: { draft } });
    await wrapper.get('textarea').setValue('😀头发，发展');
    await vi.waitFor(() => {
      const changed = wrapper
        .findAll('.result-box span.changed')
        .map((n) => n.text())
        .join('');
      expect(changed).toBe('頭髮發');
    });
    const emojiSpan = wrapper.findAll('.result-box span').find((n) => n.text() === '😀');
    expect(emojiSpan?.classes()).not.toContain('changed');
    wrapper.unmount();
  });

  it('color picker edits seven formats from a single truth source and accepts #RGB', async () => {
    const draft = reactive<Record<string, string>>({});
    const wrapper = mount(ColorPicker, { props: { draft } });
    const inputs = wrapper.findAll('input.format-input');
    expect(inputs).toHaveLength(7);
    await inputs[0]!.setValue('#0f0');
    expect((inputs[3]!.element as HTMLInputElement).value).toBe('rgb(0, 255, 0)');
    await inputs[4]!.setValue('120, 50%, 40%');
    expect(draft.color).toMatch(/^#[\da-f]{6}$/);
    wrapper.unmount();
  });

  it('qr code regenerates when correction level changes and keeps scan result separate', async () => {
    const draft = reactive<Record<string, string>>({});
    const wrapper = mount(QrCode, { props: { draft, active: true } });
    await wrapper.get('textarea').setValue('hello qr');
    await vi.waitFor(() => expect(draft.src).toBeTruthy());
    const firstSrc = draft.src;
    const changeOption = async (label: string, optionText: string) => {
      const row = wrapper.findAll('.qr-opt').find((r) => r.get('span').text() === label)!;
      await row.get('button.meowv-os-select-trigger').trigger('click');
      await flushPromises();
      const item = Array.from(
        document.body.querySelectorAll<HTMLButtonElement>(
          '.meowv-os-select-menu [role="menuitemradio"]',
        ),
      ).find((el) => el.textContent?.includes(optionText));
      expect(item).toBeTruthy();
      item!.click();
      await flushPromises();
    };
    await changeOption('纠错级别', 'H ·');
    expect(draft.src).toBe('');
    expect(wrapper.get('.qr-export-btn').attributes('disabled')).toBeDefined();
    await vi.waitFor(() => expect(draft.src && draft.src !== firstSrc).toBe(true));
    await changeOption('导出格式', 'SVG 矢量');
    const optionLabels = wrapper.findAll('.qr-opt').map((r) => r.get('span').text());
    expect(optionLabels).toContain('导出尺寸');
    expect(optionLabels).toContain('白边宽度');
    expect(draft.format).toBe('svg');
    expect(wrapper.get('.qr-export-btn').text()).toBe('导出');

    await wrapper
      .findAll('button')
      .find((b) => b.text() === '识别二维码')!
      .trigger('click');
    expect(wrapper.find('.scan-empty').exists()).toBe(true);
    expect(wrapper.find('.scan-preview.has-image').exists()).toBe(false);
    expect(wrapper.findAll('button').some((b) => b.text() === '以此生成二维码')).toBe(false);

    const file = new File(['img'], 'code.png', { type: 'image/png' });
    await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } });
    await vi.waitFor(() => expect(draft.scanResult).toBe('decoded-qr-content'));
    expect(draft.text).toBe('hello qr');
    expect(wrapper.find('.scan-empty').exists()).toBe(false);
    expect(wrapper.find('.scan-preview.has-image').exists()).toBe(true);
    wrapper.unmount();
  });

  it('qr code shows inline scan errors and opens decoded http links', async () => {
    const { default: jsQR } = await import('jsqr');
    const draft = reactive<Record<string, string>>({ tab: 'scan' });
    const wrapper = mount(QrCode, { props: { draft, active: true } });
    vi.spyOn(window, 'open').mockImplementation(() => null);

    vi.mocked(jsQR).mockReturnValueOnce(null);
    const badFile = new File(['bad'], 'bad.png', { type: 'image/png' });
    await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [badFile] } });
    await vi.waitFor(() =>
      expect(wrapper.find('.qr-result-card [role="alert"]').exists()).toBe(true),
    );

    vi.mocked(jsQR).mockReturnValueOnce({ data: 'https://meowv.com/' } as never);
    const goodFile = new File(['good'], 'good.png', { type: 'image/png' });
    await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [goodFile] } });
    await vi.waitFor(() => expect(draft.scanResult).toBe('https://meowv.com/'));
    expect(wrapper.find('.qr-result-card [role="alert"]').exists()).toBe(false);
    const openButton = wrapper.findAll('button').find((b) => b.text() === '打开链接');
    expect(openButton).toBeTruthy();
    await openButton!.trigger('click');
    expect(window.open).toHaveBeenCalledWith('https://meowv.com/', '_blank', 'noopener,noreferrer');
    wrapper.unmount();
  });

  it('image export uses current draft parameters without requiring manual apply', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const wrapper = mount(ImageTool, {
      props: { action: '', active: true, shown: true },
    });
    const imgFile = new File(['bytes'], 'sample.jpg', { type: 'image/jpeg', lastModified: 123 });
    await wrapper.findComponent(FileDrop).vm.$emit('files', [imgFile]);
    await vi.waitFor(() => expect(wrapper.findAll('.thumb-card').length).toBe(1));
    await wrapper.findAll('.img-op-nav button')[1]!.trigger('click'); // 尺寸调整
    await flushPromises();
    const percentInput = wrapper
      .findAll('input[type="number"]')
      .find((i) => (i.element as HTMLInputElement).value === '100');
    await percentInput!.setValue('50');
    // 故意不点击「应用到 N 张」直接导出
    const exportButton = wrapper.findAll('button').find((b) => b.text().startsWith('导出'));
    expect(exportButton).toBeTruthy();
    await exportButton!.trigger('click');
    await vi.waitFor(() =>
      expect(toastItems.value.some((t) => t.message.includes('已开始下载'))).toBe(true),
    );
    expect(wrapper.text()).not.toContain('已开始下载');
    expect(wrapper.text()).not.toContain('请先应用参数');
    wrapper.unmount();
  });
});

describe('pdf CJK overlay and metadata', () => {
  it('embeds CJK watermark and page number as crisp strip layers and applies metadata', async () => {
    const source = await PDFDocument.create();
    source.addPage([400, 600]);
    const blob = await buildPdf(
      [
        {
          id: 1,
          source: 0,
          index: 0,
          angle: 0,
          mark: '机密文件',
          numbered: true,
          pattern: '第 {n} 页',
        },
      ],
      [source],
      () => 1,
      undefined,
      { meta: { title: '新标题', author: 'MeowvOS' } },
    );
    const loaded = await PDFDocument.load(await blob.arrayBuffer());
    expect(loaded.getPageCount()).toBe(1);
    expect(loaded.getTitle()).toBe('新标题');
    expect(loaded.getAuthor()).toBe('MeowvOS');
  });
});
