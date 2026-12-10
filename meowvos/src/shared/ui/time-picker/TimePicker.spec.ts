import { DOMWrapper, mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import TimePicker from './TimePicker.vue';

it('syncs the time wheels from the draft and supports scrolling, clicking and keyboard selection', async () => {
  const view = mount(TimePicker, {
    attachTo: document.body,
    props: {
      modelValue: '13:40',
      'onUpdate:modelValue': (value) => {
        void view.setProps({ modelValue: value });
      },
      label: '目标时间',
      t: defaultT,
    },
  });
  try {
    const input = view.get('input');
    await input.trigger('keydown', { key: 'ArrowDown' });
    const body = new DOMWrapper(document.body);
    const hour = body.get<HTMLElement>('[data-time-part="hour"]');
    const minute = body.get<HTMLElement>('[data-time-part="minute"]');
    expect(document.activeElement).toBe(hour.element);
    expect(hour.element.scrollTop).toBe(13 * 32);
    expect(minute.findAll('[role="option"]')).toHaveLength(60);
    await hour.trigger('keydown', { key: 'End' });
    expect(input.element.value).toBe('23:40');
    minute.element.scrollTop = 59 * 32;
    await minute.trigger('scroll');
    expect(input.element.value).toBe('23:59');
    await hour.findAll('[role="option"]')[0]!.trigger('click');
    expect(input.element.value).toBe('00:59');
  } finally {
    view.unmount();
  }
});
