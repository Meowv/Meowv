// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import CalendarWidget from './CalendarWidget.vue';

it('shares one clock across previews and desktop cards at midnight and on zone changes', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-07T15:59:59.000Z'));
  const card = (timeZone: string, preview = false) =>
    mount(CalendarWidget, {
      props: {
        item: { id: 'calendar', type: 'widget', title: 'Calendar', widgetType: 'calendar' },
        size: 'mini',
        language: 'zh-CN',
        t: (key: string) => key,
        timeZone,
        preview,
      },
    });
  const preview = card('Asia/Shanghai', true);
  const shanghai = card('Asia/Shanghai');
  const utc = card('UTC');
  try {
    expect(vi.getTimerCount()).toBe(1);
    expect(preview.get('.calendar-number').text()).toBe('7');
    await vi.advanceTimersByTimeAsync(1000);
    expect(preview.get('.calendar-number').text()).toBe('8');
    expect(preview.text()).toBe(shanghai.text());
    expect(utc.get('.calendar-number').text()).toBe('7');
    await preview.setProps({ timeZone: 'UTC' });
    expect(preview.text()).toBe(utc.text());
    vi.setSystemTime(new Date('2026-12-08T16:00:01.000Z'));
    window.dispatchEvent(new Event('focus'));
    await shanghai.vm.$nextTick();
    expect(shanghai.get('.calendar-number').text()).toBe('9');
    expect(preview.get('.calendar-number').text()).toBe('8');
  } finally {
    preview.unmount();
    shanghai.unmount();
    utc.unmount();
    vi.useRealTimers();
  }
});
