import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import AppContentState from './AppContentState.vue';

it('updates one polite status while excluding decorative icons and optional controls', async () => {
  const state = mount(AppContentState, {
    props: { kind: 'loading', label: '正在打开' },
  });
  const status = state.get('[role=status]');
  expect(status.attributes('aria-atomic')).toBe('true');
  expect(status.text()).toBe('正在打开');
  expect(state.get('svg').attributes('aria-hidden')).toBe('true');
  expect(state.find('button').exists()).toBe(false);

  await state.setProps({ kind: 'error', label: '无法打开', actionLabel: '返回' });
  expect(state.get('[role=status]').element).toBe(status.element);
  expect(status.text()).toBe('无法打开');
  const button = state.get('button');
  expect(button.attributes('type')).toBe('button');
  expect(button.classes()).toContain('meowv-os-secondary-button');
  expect(state.emitted('action')).toBeUndefined();
  await button.trigger('click');
  expect(state.emitted('action')).toHaveLength(1);
  state.unmount();
});

it('shows empty-state guidance and an optional primary CTA without forcing an action', () => {
  const state = mount(AppContentState, {
    props: {
      kind: 'empty',
      layout: 'inline',
      label: '没有文件',
      detail: '从设备选择文件',
      actionLabel: '选择',
    },
  });
  expect(state.get('[role=status]').text()).toContain('从设备选择文件');
  expect(state.attributes('data-layout')).toBe('inline');
  expect(state.get('button').classes()).toContain('meowv-os-primary-button');
  state.unmount();
});
