import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import type { WidgetConfig, WidgetType } from '@/domain/widget';
import { clearToasts } from '@/shared/composables/useToast';
import WidgetConfigPanel from './WidgetConfigPanel.vue';

let view: VueWrapper | undefined;
function open(type: WidgetType, config?: WidgetConfig) {
  return (view = mount(WidgetConfigPanel, {
    props: {
      item: { id: 'test', title: '', type: 'widget', widgetType: type, widgetConfig: config },
      language: 'zh',
      t: (key) => key,
    },
  }));
}
function save(wrapper: VueWrapper) {
  return wrapper.get('.studio-primary-button').trigger('click');
}

afterEach(() => {
  view?.unmount();
  clearToasts();
});

it('validates the countdown date using its definition and saves the schema values', async () => {
  const wrapper = open('countdown');
  const date = wrapper.get('#field-targetDate');
  await date.setValue('');
  await save(wrapper);
  expect(wrapper.emitted('save')).toBeUndefined();
  expect(date.attributes('aria-invalid')).toBe('true');

  await wrapper.get('#field-eventName').setValue('Release');
  await date.setValue('2030-03-01T13:30');
  await save(wrapper);
  expect(wrapper.emitted('save')).toEqual([
    [
      'test',
      {
        widgetType: 'countdown',
        eventName: 'Release',
        targetDate: new Date(2030, 2, 1, 13, 30).toISOString(),
      },
      'medium',
    ],
  ]);
});

it('normalizes sticky note length by Unicode code point and saves the chosen color', async () => {
  const wrapper = open('stickyNote');
  await wrapper.get('textarea').setValue('😀'.repeat(1001));
  await wrapper.get('[aria-label="widget.stickyNote.color.blue"]').trigger('click');
  await save(wrapper);
  expect(wrapper.emitted('save')).toEqual([
    [
      'test',
      {
        widgetType: 'stickyNote',
        content: '😀'.repeat(1000),
        color: 'blue',
      },
      'medium',
    ],
  ]);
});

it('loads the clock editor and saves the selected time zone', async () => {
  const wrapper = open('clock');
  const picker = await vi.waitFor(() => wrapper.get('#field-timezone'));
  await picker.trigger('click');
  const zone =
    wrapper.findAll('[role="option"]').find((option) => option.text().includes('上海')) ??
    wrapper.findAll('[role="option"]').find((option) => option.text().includes('Shanghai'));
  expect(zone).toBeDefined();
  await zone!.trigger('click');
  await save(wrapper);
  expect(wrapper.emitted('save')).toEqual([
    [
      'test',
      {
        widgetType: 'clock',
        timezone: 'Asia/Shanghai',
      },
      'medium',
    ],
  ]);
});
