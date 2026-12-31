import { afterEach, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import FileDrop from '../components/FileDrop.vue';

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

it('uses the PDF tool logo icon and opens file picker from logo instead of a select button', async () => {
  const wrapper = mount(FileDrop, {
    props: { type: 'pdf', accept: '.pdf,application/pdf' },
    attachTo: document.body,
  });
  // 不再有“选择 PDF”文字按钮，logo 按钮具备可访问名称与提示。
  expect(wrapper.text()).not.toContain('选择 PDF');
  expect(wrapper.findAll('button')).toHaveLength(1);
  const logo = wrapper.get('button.drop-logo');
  expect(logo.attributes('aria-label')).toBe('选择 PDF');
  // 与工具目录里 PDF 工具的 logo（UiIcon name="pdf"）完全一致。
  expect(logo.get('svg').classes()).toContain('tabler-icon-file-type-pdf');

  const inputClick = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  await logo.trigger('click');
  expect(inputClick).toHaveBeenCalledTimes(1);
  await wrapper.get('.drop-copy').trigger('click');
  expect(inputClick).toHaveBeenCalledTimes(2);

  const input = wrapper.get('input[type="file"]');
  expect((input.element as HTMLInputElement).accept).toBe('.pdf,application/pdf');
  const file = new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' });
  Object.defineProperty(input.element, 'files', { configurable: true, value: [file] });
  await input.trigger('change');
  expect(wrapper.emitted('files')?.[0]).toEqual([[file]]);
  expect((input.element as HTMLInputElement).value).toBe('');
});

it('uses image and video icons with matching pick labels for image tool modes', () => {
  const image = mount(FileDrop, {
    props: { type: 'image', accept: 'image/*' },
  });
  expect(image.get('button.drop-logo').attributes('aria-label')).toBe('选择图片');
  const video = mount(FileDrop, {
    props: { type: 'video', accept: 'video/*' },
  });
  expect(video.get('button.drop-logo').attributes('aria-label')).toBe('选择视频');
  expect(image.get('svg').html()).not.toBe(video.get('svg').html());
  image.unmount();
  video.unmount();
});
