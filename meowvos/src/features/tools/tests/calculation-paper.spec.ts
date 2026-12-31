import { reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import { calculateLine, formatNumber } from '../modules/calculation-paper/calc';
import CalculationPaper from '../modules/calculation-paper/index.vue';
import ToolsApp from '../ToolsApp.vue';
import { catalog, search } from '../catalog';

const STORAGE_KEY = 'meowvos.tools.calculation-paper.draft';
const LEGACY_STORAGE_KEY = 'meowv-studio:preferences:v1:calculation-paper-draft';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('calculation-paper core logic', () => {
  it('sums numbers extracted from mixed text including full-width and thousands separators', () => {
    expect(calculateLine('苹果 12 元，香蕉 8.5 元')).toEqual({
      valid: true,
      mode: 'sum',
      value: 20.5,
    });
    expect(calculateLine('１２ ＋ ３４')).toEqual({ valid: true, mode: 'formula', value: 46 });
    expect(calculateLine('1,234.5 和 65.5')).toEqual({ valid: true, mode: 'sum', value: 1300 });
    expect(calculateLine('纯文本没有数字')).toEqual({ valid: false, error: '未识别到数字' });
  });

  it('evaluates formulas with precedence, parentheses, unary signs and full-width operators', () => {
    expect(calculateLine('2 × (3 ＋ 4)')).toEqual({ valid: true, mode: 'formula', value: 14 });
    expect(calculateLine('苹果 2 + 香蕉 3 × 4')).toEqual({
      valid: true,
      mode: 'formula',
      value: 14,
    });
    expect(calculateLine('10 - -2.5')).toEqual({ valid: true, mode: 'formula', value: 12.5 });
    expect(calculateLine('10 ÷ 0')).toEqual({ valid: false, error: '除数不能为 0' });
    expect(calculateLine('(3 + 4')).toEqual({ valid: false, error: '缺少右括号' });
    expect(calculateLine('2 +')).toEqual({ valid: false, error: '缺少操作数' });
    expect(calculateLine('(2 3)')).toEqual({ valid: false, error: '缺少右括号' });
    expect(calculateLine('2 3 + 4')).toEqual({ valid: false, error: '缺少运算符或括号不匹配' });
  });

  it('formats floating-point noise away and trims trailing zeros', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(1234567.125)).toBe('1234567.125');
    expect(formatNumber(-0.00000000000001)).toBe('0');
  });
});

describe('calculation-paper module', () => {
  it('auto-saves draft to localStorage, restores it and clears it explicitly', async () => {
    vi.useFakeTimers();
    const draft = reactive<Record<string, string>>({});
    const wrapper = mount(CalculationPaper, { props: { draft } });
    expect(wrapper.text()).not.toContain('草稿仅保存在当前浏览器');
    expect(wrapper.get('.calc-head-actions small').text()).toBe('每行独立计算');
    expect(wrapper.find('.calc-summary').exists()).toBe(false);
    const textarea = wrapper.get('textarea[aria-label="计算稿纸输入"]');
    await textarea.setValue('苹果 12 + 香蕉 8\n买菜 10 元，饮料 5 元');

    expect((textarea.element as HTMLTextAreaElement).value).toBe(
      '苹果 12 + 香蕉 8\n买菜 10 元，饮料 5 元',
    );
    expect(wrapper.get('.calc-summary strong').text()).toBe('35');
    expect(wrapper.findAll('.calc-results li')).toHaveLength(2);
    expect(wrapper.get('.calc-head-actions small').text()).toBe('正在保存…');

    await vi.advanceTimersByTimeAsync(300);
    await wrapper.vm.$nextTick();
    expect(localStorage.getItem(STORAGE_KEY)).toBe('苹果 12 + 香蕉 8\n买菜 10 元，饮料 5 元');
    expect(wrapper.get('.calc-head-actions small').text()).toBe('已自动保存至本地');
    wrapper.unmount();

    // 重新挂载后从本地恢复草稿
    const second = mount(CalculationPaper, {
      props: { draft: reactive<Record<string, string>>({}) },
    });
    expect((second.get('textarea').element as HTMLTextAreaElement).value).toBe(
      '苹果 12 + 香蕉 8\n买菜 10 元，饮料 5 元',
    );
    expect(second.get('.calc-head-actions small').text()).toBe('已恢复本地草稿');
    expect(second.text()).toContain('公式计算');
    expect(second.text()).toContain('提取求和');

    await second.get('[aria-label="清空草稿"]').trigger('click');
    expect((second.get('textarea').element as HTMLTextAreaElement).value).toBe('');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(second.get('.calc-head-actions small').text()).toBe('草稿已清空');
    expect(second.find('.calc-summary').exists()).toBe(false);
    second.unmount();
  });

  it('reads legacy studio draft when no new draft exists and reports storage errors', async () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, '旧稿纸 7 + 3');
    const wrapper = mount(CalculationPaper, { props: { draft: {} } });
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('旧稿纸 7 + 3');
    expect(wrapper.get('.calc-summary strong').text()).toBe('10');
    wrapper.unmount();

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const failed = mount(CalculationPaper, {
      props: { draft: reactive<Record<string, string>>({}) },
    });
    await failed.get('textarea').setValue('1 + 1');
    await vi.waitFor(() =>
      expect(failed.get('.calc-head-actions small').text()).toBe('浏览器无法保存草稿'),
    );
    expect(failed.get('.calc-head-actions small').classes()).toContain('calc-save-error');
    failed.unmount();
  });

  it('is registered in the Tools App sidebar, search and recent usage', async () => {
    const tool = catalog.find((item) => item.id === 'calculation-paper')!;
    expect(tool).toBeTruthy();
    expect(tool.title).toBe('计算稿纸');
    expect(defaultT('tools.desc.calculation-paper')).toBeTruthy();
    expect(search('计算稿纸').map((r) => r.tool.id)).toContain('calculation-paper');
    expect(search('jsgz').map((r) => r.tool.id)).toContain('calculation-paper');

    const wrapper = mount(ToolsApp, {
      props: { t: defaultT, visible: true, register: vi.fn() },
    });
    await wrapper.get('[data-tool-id="calculation-paper"]').trigger('click');
    await vi.waitFor(() =>
      expect(wrapper.find('textarea[aria-label="计算稿纸输入"]').exists()).toBe(true),
    );

    const area = wrapper.get('textarea[aria-label="计算稿纸输入"]');
    await area.setValue('苹果 12 + 香蕉 8\n2 × (3 + 4)');
    await wrapper.vm.$nextTick();
    const workspace = wrapper.findAll('.tools-workspace').find((el) => el.isVisible())!;
    expect(workspace.get('.calc-summary strong').text()).toBe('34');

    // 切换到其他工具再切回，内容保留
    await wrapper.get('[data-tool-id="color-picker"]').trigger('click');
    await flushPromises();
    await wrapper.get('[data-tool-id="calculation-paper"]').trigger('click');
    await flushPromises();
    expect(
      (wrapper.get('textarea[aria-label="计算稿纸输入"]').element as HTMLTextAreaElement).value,
    ).toBe('苹果 12 + 香蕉 8\n2 × (3 + 4)');
    wrapper.unmount();
  }, 20000);
});
