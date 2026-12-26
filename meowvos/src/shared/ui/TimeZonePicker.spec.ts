import { mount, flushPromises } from '@vue/test-utils';
import { it, expect } from 'vitest';
import { defaultT } from '@/i18n';
import TimeZonePicker from './TimeZonePicker.vue';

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
