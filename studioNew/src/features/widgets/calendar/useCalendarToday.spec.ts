// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { expect, it, vi } from 'vitest';
import { calendarDateKey } from './calendarDates';
import { useCalendarToday } from './useCalendarToday';

it('updates live calendars at midnight and on zone changes without starting a preview timer', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-07T15:59:59.000Z'));
  const Calendar = defineComponent({
    props: { zone: String, preview: Boolean },
    setup(props) {
      const today = useCalendarToday(() => props.zone, props.preview);
      return () => h('time', calendarDateKey(today.value));
    },
  });
  const preview = mount(Calendar, { props: { preview: true } });
  const shanghai = mount(Calendar, { props: { zone: 'Asia/Shanghai' } });
  const utc = mount(Calendar, { props: { zone: 'UTC' } });
  try {
    expect(vi.getTimerCount()).toBe(1);
    expect(shanghai.text()).toBe('2026-12-07');
    await vi.advanceTimersByTimeAsync(1000);
    expect(shanghai.text()).toBe('2026-12-08');
    expect(utc.text()).toBe('2026-12-07');
    await utc.setProps({ zone: 'Asia/Shanghai' });
    expect(utc.text()).toBe('2026-12-08');
    vi.setSystemTime(new Date('2026-12-08T16:00:01.000Z'));
    window.dispatchEvent(new Event('focus'));
    await shanghai.vm.$nextTick();
    expect(shanghai.text()).toBe('2026-12-09');
    expect(preview.text()).toBe('2025-06-16');
  } finally {
    preview.unmount();
    shanghai.unmount();
    utc.unmount();
    vi.useRealTimers();
  }
});
