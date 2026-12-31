import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, reactive } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import TextJsonDiff from '../modules/text-json-diff/index.vue';

const revealSpy = vi.fn();
const focusSpy = vi.fn();

vi.mock('../modules/text-json-diff/MonacoDiffEditor.vue', () => ({
  default: defineComponent({
    name: 'MonacoDiffEditorStub',
    props: {
      original: { type: String, required: true },
      modified: { type: String, required: true },
      language: { type: String, required: true },
      renderSideBySide: { type: Boolean, required: true },
    },
    emits: ['update:original', 'update:modified'],
    setup(props, { expose }) {
      expose({ reveal: revealSpy, focus: focusSpy });
      return () =>
        h('div', {
          class: 'mock-diff-editor',
          'data-language': props.language,
          'data-side-by-side': String(props.renderSideBySide),
        });
    },
  }),
}));

async function flushCompare() {
  await nextTick();
  vi.advanceTimersByTime(300);
  await nextTick();
}

describe('对比工具（文本 / JSON）界面与交互', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.removeItem('meowvos.tools.diff.prefs');
    revealSpy.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function mountTool(initial: Record<string, string> = {}) {
    const draft = reactive<Record<string, string>>({ ...initial });
    const wrapper = mount(TextJsonDiff, {
      props: { draft, shown: true },
      attachTo: document.body,
    });
    return { wrapper, draft };
  }

  it('默认文本模式并支持切换粒度、JSON 模式与并排/行内切换', async () => {
    const { wrapper, draft } = mountTool();
    expect(wrapper.attributes('aria-label')).toBe('对比工具');
    const granularityButton = wrapper.find('button[aria-label="文本对比粒度"]');
    expect(granularityButton.exists()).toBe(true);
    expect(granularityButton.text()).toContain('按行');
    expect(wrapper.find('.text-diff__panel').exists()).toBe(false);

    await granularityButton.trigger('click');
    await flushPromises();
    const wordOption = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="menu"] button'),
    ].find((el) => el.textContent?.includes('按单词'));
    expect(wordOption).toBeTruthy();
    wordOption!.click();
    await nextTick();
    expect(draft.granularity).toBe('word');
    expect(wrapper.find('button[aria-label="文本对比粒度"]').text()).toContain('按单词');

    const layoutToggle = wrapper.find('button[aria-label="切换为行内对比"]');
    await layoutToggle.trigger('click');
    expect(wrapper.find('button[aria-label="切换为并排对比"]').exists()).toBe(true);
    expect(wrapper.find('.mock-diff-editor').attributes('data-side-by-side')).toBe('false');

    const jsonButton = wrapper.findAll('.text-diff__seg button').at(1)!;
    await jsonButton.trigger('click');
    expect(wrapper.find('button[aria-label="文本对比粒度"]').exists()).toBe(false);
    expect(wrapper.find('.text-diff__panel').exists()).toBe(true);
    expect(wrapper.find('.mock-diff-editor').attributes('data-language')).toBe('json');
    wrapper.unmount();
  });

  it('载入示例、交换内容、差异计数与上一个/下一个导航可用', async () => {
    const { wrapper, draft } = mountTool();
    await wrapper.find('button[aria-label="载入示例"]').trigger('click');
    expect(draft.text).toContain('MeowvOS 1.0.0');
    expect(draft.right).toContain('MeowvOS 1.1.0');
    await flushCompare();

    const counter = wrapper.find('.text-diff__counter');
    expect(counter.text()).toMatch(/^1 \/ [1-9]\d*$/);
    const before = counter.text();

    await wrapper.find('button[aria-label="下一个差异"]').trigger('click');
    expect(counter.text()).not.toBe(before);
    await wrapper.find('button[aria-label="上一个差异"]').trigger('click');
    expect(counter.text()).toBe(before);

    const leftBefore = draft.text;
    const rightBefore = draft.right;
    await wrapper.find('button[aria-label="交换两侧内容"]').trigger('click');
    expect(draft.text).toBe(rightBefore);
    expect(draft.right).toBe(leftBefore);
    wrapper.unmount();
  });

  it('JSON 模式生成结构化差异列表并支持点击定位，非法 JSON 显示中文错误', async () => {
    const draft: Record<string, string> = {
      mode: 'json',
      jsonLeft: '{"name":"meowv","version":1}',
      jsonRight: '{"name":"meowv","version":2,"beta":true}',
    };
    const { wrapper, draft: state } = mountTool(draft);
    await flushCompare();

    const items = wrapper.findAll('.text-diff__panel-list button');
    expect(items.length).toBe(2);
    expect(wrapper.find('.text-diff__panel-summary').text()).toContain('+1');
    expect(wrapper.find('.text-diff__panel-summary').text()).toContain('~1');

    await items.at(1)!.trigger('click');
    expect(revealSpy).toHaveBeenCalled();
    expect(wrapper.find('.text-diff__panel-list button.is-current').exists()).toBe(true);

    state.jsonLeft = '{"name": }';
    await flushCompare();
    expect(wrapper.find('.text-diff__errors').exists()).toBe(true);
    expect(wrapper.find('.text-diff__errors').text()).toContain('原始 JSON：');
    expect(wrapper.find('.text-diff__counter').text()).toBe('— / —');
    wrapper.unmount();
  });

  it('设置浮层与单侧复制清空交互正确', async () => {
    const { wrapper, draft } = mountTool({ text: 'left-value', right: 'right-value' });
    await wrapper.find('button[aria-label="对比设置"]').trigger('click');
    const popover = wrapper.find('.text-diff__settings-popover');
    expect(popover.exists()).toBe(true);
    expect(popover.findAll('input[type="checkbox"]')).toHaveLength(3);

    await popover.find('input[type="checkbox"]').setValue(true);
    expect(draft.optCase).toBe('1');
    await wrapper.find('button[aria-label="对比设置"]').trigger('click');

    await wrapper.find('button[aria-label="清空原始内容"]').trigger('click');
    expect(draft.text).toBe('');
    expect(draft.right).toBe('right-value');

    draft.text = 'abc';
    await nextTick();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    await wrapper.find('button[aria-label="复制原始内容"]').trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith('abc');
    wrapper.unmount();
  });
});
