import { DOMWrapper, mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { nextTick } from 'vue';
import { defaultT } from '@/i18n';
import DatePicker from './DatePicker.vue';

it('navigates years, months and days; picks a date and returns focus to the editable field', async () => {
  const view = mount(DatePicker, {
    attachTo: document.body,
    props: {
      modelValue: '2026-12-27',
      today: '2026-12-07',
      language: 'zh',
      label: '目标日期',
      t: defaultT,
    },
  });
  try {
    const input = view.get('input');
    input.element.focus();
    await input.trigger('keydown', { key: 'ArrowDown' });
    const popup = new DOMWrapper(document.body).get('[role="dialog"]');
    expect(popup.get('[aria-current="date"]').text()).toBe('7');
    expect(document.activeElement).toBe(popup.get('[aria-pressed="true"]').element);
    await popup.get('[aria-label="选择年份"]').trigger('click');
    await popup.get('[aria-label="上一页"]').trigger('click');
    const year = popup.findAll('button').find((button) => button.text() === '2012')!;
    await year.trigger('click');
    const february = new Intl.DateTimeFormat('zh-CN', { month: 'long', timeZone: 'UTC' }).format(
      new Date('2012-02-01T00:00:00Z'),
    );
    await popup
      .findAll('button')
      .find((button) => button.text() === february)!
      .trigger('click');
    const firstDay = popup.get('[data-picker-focus]');
    await firstDay.trigger('keydown', { key: 'ArrowRight' });
    await popup.get('[data-picker-focus]').trigger('click');
    expect(view.emitted('update:modelValue')).toEqual([['2012-02-02']]);
    expect(input.element).toBe(document.activeElement);
  } finally {
    view.unmount();
  }
});

it('dismisses on Escape or outside interaction and keeps the surrounding window open', async () => {
  const view = mount(DatePicker, {
    attachTo: document.body,
    props: { modelValue: '', today: '2026-12-07', language: 'zh', label: '目标日期', t: defaultT },
  });
  try {
    const input = view.get('input');
    await input.trigger('click');
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input.element.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await nextTick();
    expect(input.attributes('aria-expanded')).toBe('false');
    await input.setValue('2028-02-29');
    expect(view.emitted('update:modelValue')).toEqual([['2028-02-29']]);
    await input.trigger('click');
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await nextTick();
    expect(input.attributes('aria-expanded')).toBe('false');
  } finally {
    view.unmount();
  }
});
