import { mount, flushPromises } from '@vue/test-utils';
import { it, expect } from 'vitest';
import { defaultT } from '@/i18n';
import TimeZonePicker from './TimeZonePicker.vue';

it('shortens only the system trigger and retains the full option and accessible name', async () => {
  const localLabel = '跟随系统：中国（北京／上海）';
  const view = mount(TimeZonePicker, {
    attachTo: document.body,
    props: {
      t: defaultT,
      modelValue: '',
      fieldId: 'short-zone',
      localLabel,
      localSummary: '跟随系统',
    },
  });
  try {
    const button = view.get('button');
    expect(button.text()).toBe('跟随系统');
    expect(button.attributes('aria-label')).toBe(localLabel);
    await button.trigger('click');
    await flushPromises();
    expect(
      document.querySelector('#short-zone-panel [aria-selected="true"]')?.textContent?.trim(),
    ).toBe(localLabel);
    document.querySelectorAll<HTMLButtonElement>('#short-zone-panel [role="option"]')[1]!.click();
    await flushPromises();
    expect(view.emitted('update:modelValue')).toEqual([['UTC']]);
    await view.setProps({ modelValue: 'Asia/Shanghai' });
    expect(button.text()).toBe('中国（北京／上海）');
    await view.setProps({ modelValue: '', localSummary: undefined });
    expect(button.text()).toBe(localLabel);
  } finally {
    view.unmount();
  }
});

it('focuses search and handles escape before the window can close', async () => {
  const view = mount(TimeZonePicker, {
    attachTo: document.body,
    props: { t: defaultT, modelValue: '', fieldId: 'test-zone' },
  });
  try {
    const button = view.get('button');
    await button.trigger('click');
    await flushPromises();
    const input = document.querySelector<HTMLInputElement>('#test-zone-panel input')!;
    expect(document.activeElement).toBe(input);
    input.value = '北京';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushPromises();
    const escape = () =>
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    expect(input.dispatchEvent(escape())).toBe(false);
    await flushPromises();
    expect(input.value).toBe('');
    expect(button.attributes('aria-expanded')).toBe('true');
    expect(input.dispatchEvent(escape())).toBe(false);
    await flushPromises();
    expect(button.attributes('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button.element);
  } finally {
    view.unmount();
  }
});
