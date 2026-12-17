import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import EditorSeparator from './EditorSeparator.vue';

it('offers the same limits to the keyboard as the pointer, without handling composition', async () => {
  const view = mount(EditorSeparator, {
    props: { modelValue: 39, max: 72, min: 25, initial: 39 },
  });
  const divider = view.get('[role=separator]');
  const value = () => view.emitted('update:modelValue')?.at(-1)?.[0];
  expect(divider.attributes('aria-orientation')).toBe('vertical');
  expect(divider.attributes('tabindex')).toBe('0');
  expect(divider.attributes('aria-valuenow')).toBe('39');
  await divider.trigger('keydown', { key: 'ArrowRight' });
  expect(value()).toBe(41);
  await divider.trigger('keydown', { key: 'ArrowLeft', shiftKey: true });
  expect(value()).toBe(31);
  await divider.trigger('keydown', { key: 'End' });
  expect(value()).toBe(72);
  await divider.trigger('keydown', { key: 'Home' });
  expect(value()).toBe(25);
  await divider.trigger('keydown', { key: 'Escape' });
  await divider.trigger('keydown', { key: 'ArrowRight', isComposing: true });
  expect(value()).toBe(25);
  await divider.trigger('keydown', { key: 'Enter' });
  expect(value()).toBe(39);
  await view.setProps({ modelValue: 72 });
  expect(divider.attributes('aria-valuenow')).toBe('72');
  await divider.trigger('dblclick');
  expect(value()).toBe(39);
});
