import { it, expect, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { lazyWindow } from '../registry';
it('retries a failed window in place with the latest props', async () => {
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(
      defineComponent({ props: { title: String }, setup: (props) => () => h('p', props.title) }),
    );
  const view = mount(lazyWindow(load), { attrs: { title: '工具' } });
  await flushPromises();
  expect(view.text()).toContain('重试');
  await view.get('button').trigger('click');
  await flushPromises();
  expect(view.text()).toBe('工具');
  expect(load).toHaveBeenCalledTimes(2);
  view.unmount();
});
