import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import CalendarDetail from './CalendarDetail.vue';

vi.mock('./holidays/useCalendarHolidays', async () => {
  const { ref } = await import('vue');
  return {
    useCalendarHolidays: () => ({
      schedule: ref({ days: new Map(), coverage: {} }),
      loading: ref(false),
    }),
  };
});

enableAutoUnmount(afterEach);
beforeEach(() => vi.setSystemTime(new Date('2026-12-08T04:00:00Z')));
afterEach(() => vi.useRealTimers());

function renderCalendar() {
  return mount(CalendarDetail, {
    attachTo: document.body,
    props: {
      item: { id: 'calendar', type: 'widget', title: '日历', widgetType: 'calendar' },
      language: 'zh',
      timeZone: 'Asia/Shanghai',
      t: defaultT,
      host: { canAddWidget: () => true, addWidget: vi.fn(), updateConfig: vi.fn() },
    },
  });
}

it('keeps today separate from the selected date and opens the dated upcoming event', async () => {
  const calendar = renderCalendar();
  const today = calendar.get('.month-day[aria-current="date"]');
  expect(today.get('.month-number').text()).toBe('8');
  expect(today.attributes('aria-pressed')).toBe('true');

  const upcoming = calendar.get('time[datetime="2027-01-01"]');
  expect(upcoming.text()).toBe(
    new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit' }).format(
      new Date(2027, 0, 1),
    ),
  );
  await calendar.get('button:has(time[datetime="2027-01-01"])').trigger('click');
  expect(calendar.get('.selected-year').text()).toBe('2027年');
  expect(calendar.get('.calendar-selected h2').text()).toBe('1月1日');
  expect(calendar.get('.calendar-event').text()).toBe('元旦');
  expect(calendar.get('.month-day[aria-pressed="true"] .month-number').text()).toBe('1');

  await calendar.get('.calendar-nav > button').trigger('click');
  expect(calendar.get('.month-day[aria-current="date"][aria-pressed="true"]').text()).toContain(
    '8',
  );
  const other = calendar.get('.month-day:not([aria-current]):not(.outside-month)');
  await other.trigger('click');
  expect(other.attributes('aria-pressed')).toBe('true');
  expect(calendar.get('.month-day[aria-current="date"]').attributes('aria-pressed')).toBe('false');
});

it('closes the month picker outside without taking focus and restores focus on Escape', async () => {
  const calendar = renderCalendar();
  const trigger = calendar.get('.calendar-title-button');
  await trigger.trigger('click');
  const input = calendar.get('.calendar-picker input');
  expect(document.activeElement).toBe(input.element);
  await input.trigger('pointerdown');
  expect(trigger.attributes('aria-expanded')).toBe('true');
  await input.trigger('keydown', { key: 'Escape' });
  expect(trigger.attributes('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger.element);

  await trigger.trigger('click');
  const next = calendar.get<HTMLButtonElement>('.calendar-arrows button:last-child');
  next.element.focus();
  await next.trigger('pointerdown');
  expect(trigger.attributes('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(next.element);

  await trigger.trigger('click');
  await calendar.get('.calendar-picker input').setValue('2024');
  await calendar.get('.calendar-picker-months button:nth-child(2)').trigger('click');
  expect(trigger.text()).toContain('2024年2月');
  expect(calendar.findAll('.month-day:not(.outside-month)')).toHaveLength(29);
});
