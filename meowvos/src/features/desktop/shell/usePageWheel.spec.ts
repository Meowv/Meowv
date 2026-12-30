import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import type { DesktopScrollDirection } from '@/domain/desktop';
import { usePageWheel } from './usePageWheel';

/**
 * 滚轮仲裁的边界：一次 burst 只归属一个消费者，
 * 惯性尾部不能连翻多页，页内滚动到边界也不在本次手势里续成翻页。
 */

interface ScrollBoxOptions {
  scrollTop?: number;
  scrollHeight?: number;
  clientHeight?: number;
}

function scrollBox({
  scrollTop = 0,
  scrollHeight = 600,
  clientHeight = 600,
}: ScrollBoxOptions = {}) {
  const element = document.createElement('div');
  let top = scrollTop;
  Object.defineProperty(element, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = value;
    },
  });
  Object.defineProperty(element, 'scrollHeight', { configurable: true, get: () => scrollHeight });
  Object.defineProperty(element, 'clientHeight', { configurable: true, get: () => clientHeight });
  return element;
}

function setup(
  options: {
    direction?: DesktopScrollDirection;
    page?: HTMLElement;
    total?: number;
    blocked?: () => boolean;
  } = {},
) {
  const direction = ref<DesktopScrollDirection>(options.direction ?? 'horizontal');
  const viewport = ref({ width: 1000, height: 600 });
  const page = options.page ?? scrollBox();
  const calls: number[] = [];
  let current = 0;
  const total = options.total ?? 3;
  const area = ref<HTMLElement | null>(null);

  const Host = defineComponent({
    setup() {
      usePageWheel({
        area,
        direction,
        viewport,
        blocked: options.blocked ?? (() => false),
        pageElement: () => page,
        currentPage: () => current,
        totalPages: () => total,
        goToPage: (index) => {
          calls.push(index);
          current = index;
        },
      });
      return () => h('div', { ref: area, 'data-area': '' });
    },
  });

  const wrapper = mount(Host, { attachTo: document.body });
  return {
    wrapper,
    area: wrapper.get<HTMLElement>('[data-area]').element,
    direction,
    calls,
    currentPage: () => current,
  };
}

function wheel(target: HTMLElement, init: WheelEventInit): WheelEvent {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('horizontal', () => {
  it('leaves plain vertical wheel to in-page scrolling', async () => {
    const { area, calls } = setup();
    await nextTick();
    const event = wheel(area, { deltaY: 240 });
    expect(calls).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('pages on a horizontal wheel gesture', async () => {
    const { area, calls } = setup();
    await nextTick();
    const event = wheel(area, { deltaX: 120 });
    expect(calls).toEqual([1]);
    expect(event.defaultPrevented).toBe(true);
  });

  it('accumulates a burst until the distance threshold is reached', async () => {
    const { area, calls } = setup();
    await nextTick();
    wheel(area, { deltaX: 20 });
    wheel(area, { deltaX: 20 });
    expect(calls).toEqual([]);
    wheel(area, { deltaX: 25 });
    expect(calls).toEqual([1]);
  });

  it('treats shift + vertical wheel as an explicit horizontal gesture', async () => {
    const { area, calls } = setup();
    await nextTick();
    wheel(area, { deltaY: 120, shiftKey: true });
    expect(calls).toEqual([1]);
  });

  it('ignores ctrl/meta zoom gestures', async () => {
    const { area, calls } = setup();
    await nextTick();
    const event = wheel(area, { deltaX: 240, ctrlKey: true });
    expect(calls).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('does not page while a form control owns the gesture', async () => {
    const { area, calls } = setup();
    const input = document.createElement('input');
    area.appendChild(input);
    await nextTick();
    wheel(input, { deltaX: 240 });
    expect(calls).toEqual([]);
  });

  it('stays on the first and last page without leaking scroll to the browser', async () => {
    const { area, calls } = setup();
    await nextTick();
    const back = wheel(area, { deltaX: -240 });
    expect(calls).toEqual([]);
    expect(back.defaultPrevented).toBe(true);

    wheel(area, { deltaX: 240 });
    expect(calls).toEqual([1]);
    vi.advanceTimersByTime(200);
    wheel(area, { deltaX: 240 });
    expect(calls).toEqual([1, 2]);
    vi.advanceTimersByTime(200);
    const forward = wheel(area, { deltaX: 240 });
    expect(calls).toEqual([1, 2]);
    expect(forward.defaultPrevented).toBe(true);
  });
});

describe('vertical', () => {
  it('gives the whole burst to native scrolling while the page can still move', async () => {
    const page = scrollBox({ scrollTop: 0, scrollHeight: 1800 });
    const { area, calls } = setup({ direction: 'vertical', page });
    await nextTick();
    wheel(area, { deltaY: 120 });
    // 同一串事件中途滚到底，仍然属于页内滚动。
    page.scrollTop = 1200;
    for (let index = 0; index < 4; index += 1) wheel(area, { deltaY: 120 });
    expect(calls).toEqual([]);

    vi.advanceTimersByTime(200);
    wheel(area, { deltaY: 120 });
    expect(calls).toEqual([1]);
  });

  it('pages on a new burst once the page is already at its edge', async () => {
    const { area, calls } = setup({
      direction: 'vertical',
      page: scrollBox({ scrollTop: 1200, scrollHeight: 1800 }),
    });
    await nextTick();
    wheel(area, { deltaY: 120 });
    expect(calls).toEqual([1]);
  });

  it('stays on the first page and blocks outer scroll at the top edge', async () => {
    const { area, calls } = setup({
      direction: 'vertical',
      page: scrollBox({ scrollTop: 0, scrollHeight: 1800 }),
    });
    await nextTick();
    const event = wheel(area, { deltaY: -120 });
    expect(calls).toEqual([]);
    expect(event.defaultPrevented).toBe(true);
  });

  it('pages only once per inertial burst', async () => {
    const { area, calls } = setup({ direction: 'vertical' });
    await nextTick();
    wheel(area, { deltaY: 120 });
    for (let index = 0; index < 6; index += 1) wheel(area, { deltaY: 400 });
    expect(calls).toEqual([1]);

    vi.advanceTimersByTime(200);
    wheel(area, { deltaY: 120 });
    expect(calls).toEqual([1, 2]);
  });

  it('drops the burst when the direction changes', async () => {
    const { area, calls, direction } = setup({ direction: 'vertical' });
    await nextTick();
    wheel(area, { deltaY: 120 });
    expect(calls).toEqual([1]);
    direction.value = 'horizontal';
    await nextTick();
    // 新的横向 burst 从零开始，不会被上一串的累计距离带走。
    wheel(area, { deltaX: 10 });
    expect(calls).toEqual([1]);
  });
});

it('does not page while the desktop reports a blocking state', async () => {
  let blocked = false;
  const { area, calls } = setup({ blocked: () => blocked });
  await nextTick();
  blocked = true;
  wheel(area, { deltaX: 240 });
  expect(calls).toEqual([]);
});
