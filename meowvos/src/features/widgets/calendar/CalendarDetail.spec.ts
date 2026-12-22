import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import {
  createWindowCommandRegistry,
  WINDOW_COMMAND_BIND,
  type WindowCommandProvider,
} from '@/shared/windows/commands';
import { defaultT } from '@/i18n';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
import type { WidgetHost } from '../contract';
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
afterEach(() => {
  clearToasts();
  vi.useRealTimers();
});

const commands = createWindowCommandRegistry(
  () => true,
  () => 0,
);
function renderCalendar(
  host: WidgetHost = {
    canAddWidget: () => true,
    addWidget: vi.fn(),
    updateConfig: vi.fn(),
  },
) {
  return mount(CalendarDetail, {
    attachTo: document.body,
    global: {
      provide: {
        [WINDOW_COMMAND_BIND as symbol]: (provider: WindowCommandProvider) =>
          commands.register('calendar', provider),
      },
    },
    props: {
      item: { id: 'calendar', type: 'widget', title: '日历', widgetType: 'calendar' },
      language: 'zh',
      timeZone: 'Asia/Shanghai',
      t: defaultT,
      host,
    },
  });
}

it('mirrors the view and picker, preserving the selection when the date focus moves', async () => {
  const calendar = renderCalendar();
  const run = (id: string) => commands.open('calendar')?.run('view.calendar.' + id, 'menu');
  expect(run('year')).toBe(true);
  await nextTick();
  const today = expectDateFocus(calendar, '2026-12-08');
  await today.trigger('keydown', { key: 'ArrowRight' });
  expect(run('month')).toBe(true);
  await nextTick();
  expectDateFocus(calendar, '2026-12-09');
  expect(calendar.get('.calendar-selected h2').text()).toBe('12月8日');
  expect(commands.entries('calendar').find((entry) => entry.checked)?.id).toBe(
    'view.calendar.month',
  );
  expect(run('jump')).toBe(true);
  await nextTick();
  expect(document.activeElement).toBe(calendar.get('.calendar-picker input').element);
  await calendar.get('.calendar-picker-months button:nth-child(2)').trigger('click');
  expectDateFocus(calendar, '2026-02-08');
  expect(run('today')).toBe(true);
  await nextTick();
  expectDateFocus(calendar, '2026-12-08');
});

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

function expectDateFocus(calendar: ReturnType<typeof renderCalendar>, key: string) {
  const stops = calendar
    .findAll<HTMLButtonElement>('.year-day, .month-day')
    .filter(({ element }) => !element.disabled && element.tabIndex >= 0);
  expect(stops).toHaveLength(1);
  expect(stops[0].attributes('data-calendar-day')).toBe(key);
  expect(document.activeElement).toBe(stops[0].element);
  return stops[0];
}

it('keeps a single date stop with native Tab and activation in year and month views', async () => {
  const calendar = renderCalendar();
  await calendar.get('.calendar-segments button:first-child').trigger('click');
  expect(calendar.findAll('.year-day')).toHaveLength(365);
  const headings = calendar.findAll<HTMLButtonElement>('.year-month-title');
  expect(headings).toHaveLength(12);
  expect(headings.every(({ element }) => element.tabIndex === 0)).toBe(true);
  const today = expectDateFocus(calendar, '2026-12-08');
  expect(today.attributes('aria-current')).toBe('date');
  for (const init of [
    { key: 'Tab' },
    { key: 'Tab', shiftKey: true },
    { key: 'Enter' },
    { key: ' ' },
    { key: 'ArrowLeft', altKey: true },
  ]) {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    expect(today.element.dispatchEvent(event)).toBe(true);
  }
  await today.trigger('keydown', { key: 'ArrowRight' });
  const next = expectDateFocus(calendar, '2026-12-09');
  expect(today.attributes('aria-current')).toBe('date');
  await next.trigger('click');
  const selected = expectDateFocus(calendar, '2026-12-09');
  expect(selected.attributes('aria-pressed')).toBe('true');
  await selected.trigger('keydown', { key: 'Home' });
  await expectDateFocus(calendar, '2026-12-07').trigger('keydown', { key: 'End' });
  await expectDateFocus(calendar, '2026-12-13').trigger('keydown', { key: 'ArrowUp' });
  expectDateFocus(calendar, '2026-12-06');
  expect(selected.attributes('aria-pressed')).toBe('true');
  expect(calendar.get('.calendar-selected h2').text()).toBe('12月9日');
  await calendar.get('.calendar-segments button:first-child').trigger('click');
  await calendar.get('.year-month:nth-child(2) .year-month-title').trigger('click');
  expect(expectDateFocus(calendar, '2026-02-09').attributes('aria-pressed')).toBe('true');
});

it('moves the date stop across leap days, year boundaries and picker jumps', async () => {
  vi.setSystemTime(new Date('2024-02-29T04:00:00Z'));
  const calendar = renderCalendar();
  await calendar.get('.calendar-segments button:first-child').trigger('click');
  expect(calendar.findAll('.year-day')).toHaveLength(366);
  await expectDateFocus(calendar, '2024-02-29').trigger('keydown', { key: 'ArrowRight' });
  await expectDateFocus(calendar, '2024-03-01').trigger('keydown', { key: 'ArrowLeft' });
  await expectDateFocus(calendar, '2024-02-29').trigger('click');
  await calendar.get('.calendar-arrows button:last-child').trigger('click');
  expect(calendar.get('.month-day[tabindex="0"]').attributes('data-calendar-day')).toBe(
    '2024-03-29',
  );
  await calendar.get('.calendar-title-button').trigger('click');
  await calendar.get('.calendar-picker-months button:last-child').trigger('click');
  await expectDateFocus(calendar, '2024-12-29').trigger('keydown', { key: 'ArrowDown' });
  expectDateFocus(calendar, '2025-01-05');
  await calendar.get('.calendar-segments button:first-child').trigger('click');
  await expectDateFocus(calendar, '2025-01-05').trigger('keydown', { key: 'ArrowUp' });
  expectDateFocus(calendar, '2024-12-29');
  expect(calendar.get('.calendar-title-button').text()).toContain('2024年');
  await calendar.get('.calendar-title-button').trigger('click');
  const input = calendar.get('.calendar-picker input');
  await input.setValue('2100');
  await input.trigger('keydown', { key: 'Enter' });
  await expectDateFocus(calendar, '2100-12-29').trigger('keydown', { key: 'ArrowDown' });
  expectDateFocus(calendar, '2100-12-29');
});

it('adds a countdown for the right-clicked day as an end-of-day ISO target in the calendar time zone', async () => {
  const host: WidgetHost = {
    canAddWidget: () => true,
    addWidget: vi.fn(),
    updateConfig: vi.fn(),
    hasCountdown: vi.fn(() => false),
  };
  const calendar = renderCalendar(host);
  await calendar
    .get('.month-day[data-calendar-day="2026-12-15"]')
    .trigger('contextmenu', { clientX: 40, clientY: 60 });
  expect(calendar.get('.calendar-selected h2').text()).toBe('12月15日');
  const item = document.querySelector<HTMLButtonElement>('[data-menu-id="add-countdown"]');
  expect(item?.textContent).toContain('12月15日');
  expect(item?.disabled).toBe(false);
  item!.click();
  expect(host.addWidget).toHaveBeenCalledWith(
    'countdown',
    'medium',
    expect.objectContaining({
      widgetType: 'countdown',
      eventName: expect.stringContaining('12月15'),
      targetDate: '2026-12-15T15:59:00.000Z',
    }),
  );
  expect(toastItems.value.at(-1)?.message).toBe(defaultT('widget.calendar.countdownAdded'));
});

it('disables the countdown entry when the host already holds a countdown for that day', async () => {
  const host: WidgetHost = {
    canAddWidget: () => true,
    addWidget: vi.fn(),
    updateConfig: vi.fn(),
    hasCountdown: vi.fn(() => true),
  };
  const calendar = renderCalendar(host);
  await calendar.get('.month-day[data-calendar-day="2026-12-15"]').trigger('contextmenu');
  const item = document.querySelector<HTMLButtonElement>('[data-menu-id="add-countdown"]');
  expect(host.hasCountdown).toHaveBeenCalledWith('2026-12-15T15:59:00.000Z');
  expect(item?.disabled).toBe(true);
  expect(item?.textContent).toContain(defaultT('widget.calendar.countdownAdded'));
});

it('opens the countdown menu from the year view and the keyboard', async () => {
  const host: WidgetHost = {
    canAddWidget: () => true,
    addWidget: vi.fn(),
    updateConfig: vi.fn(),
    hasCountdown: vi.fn(() => false),
  };
  const calendar = renderCalendar(host);
  await calendar.get('.calendar-segments button:first-child').trigger('click');
  await calendar
    .get('.year-day[data-calendar-day="2026-02-01"]')
    .trigger('contextmenu', { clientX: 10, clientY: 20 });
  expect(document.querySelector('[data-menu-id="add-countdown"]')?.textContent).toContain('2月1日');
  expect(
    calendar.get('[data-calendar-year] [aria-pressed="true"]').attributes('data-calendar-day'),
  ).toBe('2026-02-01');

  await calendar.get('.calendar-segments button:last-child').trigger('click');
  await nextTick();
  expect(document.querySelector('[data-menu-id="add-countdown"]')).toBeNull();
  const day = calendar.get<HTMLButtonElement>('.month-day[data-calendar-day="2026-02-15"]');
  day.element.focus();
  await day.trigger('keydown', { key: 'ContextMenu' });
  const item = document.querySelector<HTMLButtonElement>('[data-menu-id="add-countdown"]');
  expect(item?.textContent).toContain('2月15日');
  item!.click();
  expect(host.addWidget).toHaveBeenCalledWith(
    'countdown',
    'medium',
    expect.objectContaining({ targetDate: '2026-02-15T15:59:00.000Z' }),
  );

  day.element.focus();
  await day.trigger('keydown', { key: 'F10', shiftKey: true });
  expect(document.querySelector('[data-menu-id="add-countdown"]')).not.toBeNull();
});

it('reports a warning toast when the host rejects the countdown', async () => {
  const host: WidgetHost = {
    canAddWidget: () => true,
    addWidget: vi.fn(() => false),
    updateConfig: vi.fn(),
  };
  const calendar = renderCalendar(host);
  await calendar.get('.month-day[data-calendar-day="2026-12-15"]').trigger('contextmenu');
  document.querySelector<HTMLButtonElement>('[data-menu-id="add-countdown"]')!.click();
  expect(toastItems.value.at(-1)).toMatchObject({
    kind: 'warning',
    message: defaultT('widget.calendar.desktopFull'),
  });
});
