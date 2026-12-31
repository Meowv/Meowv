import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import JsonGraph from '../modules/json/JsonGraph.vue';

describe('JSON 节点图谱布局', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('生成正确卡片高度、行偏移与父子连线', async () => {
    vi.useFakeTimers();
    const wrapper = mount(JsonGraph, {
      props: { source: '{"b":2,"a":{"x":1,"y":[10,20,30]},"s":"hi"}' },
      attachTo: document.body,
    });
    vi.advanceTimersByTime(600);
    await nextTick();
    vi.advanceTimersByTime(400);
    await nextTick();

    const cards = wrapper.findAll('rect.node-card');
    expect(cards.length).toBe(3); // root + a 对象 + y 数组
    const heights = cards.map((c) => Number(c.attributes('height')));
    expect(heights[0]).toBe(34 + 3 * 26 + 8); // b / a / s 三行
    expect(heights[1]).toBe(34 + 2 * 26 + 8); // x / y 两行
    expect(heights[2]).toBe(34 + 3 * 26 + 8); // 0 / 1 / 2 三行

    const transforms = wrapper.findAll('g > g[transform]').map((g) => g.attributes('transform'));
    expect(transforms).toContain('translate(0 34)');
    expect(transforms).toContain('translate(0 60)');
    expect(transforms).toContain('translate(0 86)');
    expect(wrapper.findAll('path.graph-edge').length).toBe(2);
    wrapper.unmount();
  });

  it('超过 500 个对象节点时展示超限提示而不是卡死', async () => {
    vi.useFakeTimers();
    const big = JSON.stringify({ list: Array.from({ length: 600 }, (_, i) => ({ i })) });
    const wrapper = mount(JsonGraph, { props: { source: big } });
    vi.advanceTimersByTime(600);
    await nextTick();
    expect(wrapper.text()).toContain('数据过大，暂不支持可视化');
    wrapper.unmount();
  });
});
