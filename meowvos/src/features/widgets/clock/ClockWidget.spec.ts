import { mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import { systemTimeZone } from '@/shared/time/timeZones';
import type { WidgetCardProps } from '../contract';
import ClockWidget from './ClockWidget.vue';

const views: VueWrapper[] = [];
const item: WidgetCardProps['item'] = {
  id: 'clock',
  type: 'widget',
  title: '时钟',
  widgetType: 'clock',
};

function render(props: Partial<WidgetCardProps> = {}) {
  const view = mount(ClockWidget, {
    props: { item, size: 'small', language: 'zh', timeZone: 'Asia/Tokyo', t: defaultT, ...props },
  });
  views.push(view);
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.setSystemTime(new Date('2026-12-06T14:59:59.750Z'));
});

afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each([
  { size: 'mini', numbers: ['12', '3', '6', '9'], minuteTicks: 0 },
  { size: 'small', numbers: [], minuteTicks: 0 },
  {
    size: 'medium',
    numbers: ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'],
    minuteTicks: 48,
  },
] as const)(
  'renders the $size face and a static gallery preview',
  ({ size, numbers, minuteTicks }) => {
    const view = render({ size, preview: true });
    expect(view.get('svg').attributes('viewBox')).toBe('0 0 200 200');
    expect(view.findAll('.clock-numbers text').map((number) => number.text())).toEqual(numbers);
    expect(view.findAll('.clock-hour-ticks line')).toHaveLength(12);
    expect(view.findAll('.clock-minute-ticks line')).toHaveLength(minuteTicks);
    expect(view.find('.clock-readout').exists()).toBe(size === 'small');
    expect(view.find('.clock-dial-date').exists()).toBe(size === 'medium');
    expect(view.get('.clock-second-hand').attributes('transform')).toBe('rotate(0 100 100)');
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('aligns live clocks at the next second and updates the date at local midnight', async () => {
  const first = render();
  const second = render({ size: 'medium' });
  await nextTick();
  expect(vi.getTimerCount()).toBe(1);
  expect(first.get('time').text()).toBe('23:59');
  expect(first.get('.clock-digital-date').text()).toBe('12月6日 周日');
  expect(first.get('.clock-second-hand').attributes('transform')).toBe('rotate(354 100 100)');

  await vi.advanceTimersByTimeAsync(250);

  expect(first.get('time').text()).toBe('00:00');
  expect(first.get('.clock-digital-date').text()).toBe('12月7日 周一');
  for (const view of [first, second]) {
    expect(view.get('.clock-second-hand').attributes('transform')).toBe('rotate(0 100 100)');
    expect(view.get('.clock-minute-hand').attributes('transform')).toBe('rotate(0 100 100)');
    expect(view.get('.clock-hour-hand').attributes('transform')).toBe('rotate(0 100 100)');
  }

  views.shift()!.unmount();
  expect(vi.getTimerCount()).toBe(1);
  views.shift()!.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('reacts to time-zone changes, honors a valid override, and falls back for invalid zones', async () => {
  const following = render();
  const override = render({
    item: { ...item, widgetConfig: { widgetType: 'clock', timezone: 'Asia/Tokyo' } },
  });
  expect(override.get('.clock-zone').text()).toBe('东京');

  await following.setProps({ timeZone: 'Asia/Shanghai' });
  await override.setProps({ timeZone: 'Asia/Shanghai' });
  expect(following.get('time').text()).toBe('22:59');
  expect(override.get('time').text()).toBe('23:59');

  await override.setProps({
    item: { ...item, widgetConfig: { widgetType: 'clock', timezone: 'bad-zone' } },
  });
  expect(override.get('time').text()).toBe('22:59');

  await following.setProps({ timeZone: systemTimeZone() });
  await override.setProps({ timeZone: 'bad-zone' });
  expect(override.get('time').text()).toBe(following.get('time').text());
  expect(override.find('.clock-zone').exists()).toBe(false);
});

it('pauses in the background and immediately resyncs, including after a daylight-saving jump', async () => {
  vi.setSystemTime(new Date('2026-03-08T06:59:59.750Z'));
  const view = render({ timeZone: 'America/New_York' });
  await nextTick();
  expect(view.get('time').text()).toBe('01:59');

  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(vi.getTimerCount()).toBe(0);
  vi.setSystemTime(new Date('2026-03-08T07:00:00.300Z'));
  expect(view.get('time').text()).toBe('01:59');

  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await nextTick();
  expect(view.get('time').text()).toBe('03:00');
  expect(vi.getTimerCount()).toBe(1);
  expect(view.get('.clock-hour-hand').attributes('transform')).toBe('rotate(90 100 100)');

  await view.setProps({ timeZone: 'Asia/Tokyo' });
  expect(view.get('time').text()).toBe('16:00');
  vi.setSystemTime(new Date('2026-03-08T03:00:00Z'));
  window.dispatchEvent(new Event('pageshow'));
  await nextTick();
  expect(view.get('time').text()).toBe('12:00');
});
