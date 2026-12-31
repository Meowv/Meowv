import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { reactive } from 'vue';
import ColorPicker from './index.vue';

function mountPicker(draft: Record<string, string> = {}) {
  const state = reactive(draft);
  const wrapper = mount(ColorPicker, { props: { draft: state } });
  return { wrapper, draft: state };
}

function formatInput(wrapper: ReturnType<typeof mount>, label: string) {
  return wrapper.get(`input.format-input[data-format="${label}"]`);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('color picker UI improvements', () => {
  it('lists all seven formats directly without group tabs and syncs opacity changes', async () => {
    const { wrapper } = mountPicker({ color: '#0d2e5e' });
    expect(wrapper.find('.seg').exists()).toBe(false);
    expect(wrapper.findAll('input.format-input').map((i) => i.attributes('data-format'))).toEqual([
      'HEX',
      'RGBA',
      'HSLA',
      'RGB',
      'HSL',
      'HSV',
      'CMYK',
    ]);

    await wrapper.get('input[aria-label="透明度"]').setValue('50');
    expect(wrapper.get('.alpha-value').text()).toBe('50%');
    expect((formatInput(wrapper, 'RGBA').element as HTMLInputElement).value).toBe(
      'rgba(13, 46, 94, 0.5)',
    );
    wrapper.unmount();
  });

  it('renders rounded slider wrappers and explicit native color button instead of bare circle', () => {
    const { wrapper } = mountPicker();
    expect(wrapper.findAll('.slider-track input[type="range"]')).toHaveLength(2);
    expect(wrapper.get('.native-color-btn').attributes('title')).toBe('打开系统色板');
    expect(wrapper.find('.color-preview-wrap').exists()).toBe(false);
    expect(wrapper.find('.tool-statusbar').exists()).toBe(false);
    const handle = wrapper.get('.sv i');
    expect(handle.attributes('style')).toContain('clamp(10px,');
    expect(handle.attributes('style')).toContain('100% - 10px');
    wrapper.unmount();
  });

  it('shows AA/AAA badges, contrast preview on background, quick backgrounds and swap', async () => {
    const { wrapper } = mountPicker({ color: '#0d2e5e' });
    expect(wrapper.get('.contrast-ratio').text()).toMatch(/^\d+\.\d{2}:1$/);
    expect(wrapper.findAll('.contrast-badge.pass')).toHaveLength(2);

    await wrapper.get('button[aria-label="黑色背景"]').trigger('click');
    expect(wrapper.get('.preview-banner').attributes('style')).toContain(
      'background-color: rgb(0, 0, 0)',
    );
    expect(wrapper.findAll('.contrast-badge.pass')).toHaveLength(0);

    await wrapper.get('button[aria-label="白色背景"]').trigger('click');
    expect(wrapper.findAll('.contrast-badge.pass')).toHaveLength(2);

    const hexBefore = wrapper.get('.preview-hex').text();
    await wrapper.get('button[aria-label="前景背景互换"]').trigger('click');
    expect(wrapper.get('.preview-hex').text()).toBe('#FFFFFF');
    expect(wrapper.get('button[aria-label="白色背景"]').classes()).not.toContain('active');
    expect(hexBefore).not.toBe('#FFFFFF');
    wrapper.unmount();
  });

  it('gives inline copy feedback on format copy buttons', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    const { wrapper } = mountPicker({ color: '#0d2e5e' });
    const copyBtn = wrapper.findAll('.copy-btn')[0]!;
    expect(copyBtn.attributes('aria-label')).toBe('复制 HEX');
    await copyBtn.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('.copy-btn')[0]!.attributes('aria-label')).toBe('已复制 HEX');
    expect(wrapper.findAll('.copy-btn')[0]!.classes()).toContain('copied');
    wrapper.unmount();
  });

  it('merges palettes into left card with active highlight, remove badges and custom saved colors', async () => {
    const { wrapper, draft } = mountPicker({ color: '#3479dc' });
    expect(wrapper.find('.palette-section').exists()).toBe(true);
    expect(wrapper.findAll('section.tool-card')).toHaveLength(2);

    const activePresets = wrapper
      .findAll('.palette-block')
      .find((b) => b.text().includes('常用色板'))!
      .findAll('.swatch-btn[aria-pressed="true"]');
    expect(activePresets).toHaveLength(1);

    await wrapper.get('button.save-btn').trigger('click');
    expect(draft.custom).toBe('#3479dc');
    await wrapper.get('button.save-btn').trigger('click');
    expect(draft.custom).toBe('#3479dc');

    const customBlock = wrapper
      .findAll('.palette-block')
      .find((b) => b.text().includes('收藏色板'))!;
    await customBlock.get('.swatch-remove').trigger('click');
    expect(draft.custom).toBe('');

    // 触发一次 remember 写入最近使用，再验证可见删除按钮与清除
    await wrapper.get('input[aria-label="色相"]').setValue('200');
    await wrapper.get('input[aria-label="色相"]').trigger('change');
    expect(draft.recent).toBeTruthy();
    const recentBlock = wrapper
      .findAll('.palette-block')
      .find((b) => b.text().includes('最近使用'))!;
    await recentBlock.get('.swatch-remove').trigger('click');
    expect(draft.recent).toBe('');
    wrapper.unmount();
  });
});
