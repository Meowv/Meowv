import { expect, it } from 'vitest';
import { createPinia } from 'pinia';
import { mount } from '@vue/test-utils';
import { defaultT } from '@/i18n';
import { booksContinueDefinition } from './definition';
import ContinueWidget from './ContinueWidget.vue';

const props = {
  item: { id: 'continue', title: '阅读', type: 'widget', widgetType: 'booksContinue' },
  size: 'medium',
  language: 'zh',
  t: defaultT,
} as const;
it('renders a static preview without storage or a live application', async () => {
  const wrapper = mount(ContinueWidget, { props: { ...props, preview: true } });
  expect(wrapper.text()).toContain('36%');
  await wrapper.trigger('click');
  expect(wrapper.emitted('open-app')).toBeUndefined();
  wrapper.unmount();
});
it('opens the reader, keeps private metadata out of layout and only offers 2×2', async () => {
  const wrapper = mount(ContinueWidget, { props, global: { plugins: [createPinia()] } });
  expect(wrapper.text()).toContain('打开阅读');
  await wrapper.trigger('click');
  expect(wrapper.emitted('open-app')?.[0][0]).toBe('books');
  expect(booksContinueDefinition.layout.sizes).toEqual(['medium']);
  expect(
    booksContinueDefinition.config.normalize?.({
      widgetType: 'booksContinue',
      title: 'private',
    } as never),
  ).toEqual({ widgetType: 'booksContinue' });
  wrapper.unmount();
});
