import { mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import type { WidgetCardProps } from '../contract';
import ClockWidget from '../clock/ClockWidget.vue';
import CountdownWidget from './CountdownWidget.vue';

const views: VueWrapper[] = [];
const item: WidgetCardProps['item'] = {
  id: 'countdown',
  type: 'widget',
  title: '倒计时',
  widgetType: 'countdown',
};
function render(props?: Partial<WidgetCardProps>) {
  const view = mount(CountdownWidget, {
    props: { item, size: 'mini', language: 'zh', t: defaultT, ...props },
  });
  views.push(view);
  return view;
}
const target = (targetDate: string, eventName = ''): typeof item => ({
  ...item,
  widgetConfig: { widgetType: 'countdown', targetDate, eventName },
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-26T15:59:59.750Z'));
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
});

afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each(['mini', 'small', 'medium'] as const)(
  'shows the same static sample at %s',
  async (size) => {
    const view = render({ size, preview: true });
    expect(view.get('.countdown-title').text()).toBe(defaultT('widget.gallery.sampleEvent'));
    expect(view.get('.countdown-number').text()).toBe('19');
    expect(view.find('.countdown-time').exists()).toBe(size !== 'mini');
    expect(view.findAll('.countdown-units small')).toHaveLength(size === 'medium' ? 3 : 0);
    const initial = view.text();
    await vi.advanceTimersByTimeAsync(2000);
    expect(view.text()).toBe(initial);
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('shows a repair state for missing and impossible dates and keeps precise long day counts', async () => {
  const view = render();
  expect(view.text()).toContain('请设置日期');
  expect(view.text()).not.toContain('0天');
  await view.setProps({ item: target('2026-02-30', '错误日期') });
  expect(view.get('[data-countdown-status]').attributes('data-countdown-status')).toBe('invalid');
  await view.setProps({ item: target('1900-01-01T00:00:00.000Z', '过去的事件') });
  expect(view.get('.countdown-number').text()).toMatch(/^\d{5}$/);
  expect(view.text()).toContain('已过去');
});

it('shares one timer with clocks, handles the target second, and resyncs on return', async () => {
  const clock = mount(ClockWidget, {
    props: { item: { ...item, widgetType: 'clock' }, size: 'small', language: 'zh', t: defaultT },
  });
  views.push(clock);
  const first = render({ item: target('2026-12-26T16:00:00Z') });
  const second = render({ item: target('2026-12-26T17:00:00Z'), size: 'small' });
  expect(vi.getTimerCount()).toBe(1);
  expect(first.get('.countdown-compact-time').text()).toBe('00:00:01');

  await vi.advanceTimersByTimeAsync(250);
  expect(first.text()).toContain('已到达');
  expect(first.get('.countdown-compact-time').text()).toBe('00:00:00');

  await vi.advanceTimersByTimeAsync(1000);
  expect(first.text()).toContain('已过去');
  expect(first.get('.countdown-compact-time').text()).toBe('00:00:01');
  expect(second.get('.countdown-time').text()).toBe('00:59:59');

  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(vi.getTimerCount()).toBe(0);
  vi.setSystemTime(new Date('2026-12-26T18:00:00Z'));
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await nextTick();
  expect(second.get('.countdown-time').text()).toBe('01:00:00');
  expect(vi.getTimerCount()).toBe(1);

  views.shift()!.unmount();
  expect(vi.getTimerCount()).toBe(1);
  for (const view of views.splice(0)) view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
