import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, provide } from 'vue';
import { defaultT } from '@/i18n';
import { WINDOW_COMMAND_BIND, type WindowCommandProvider } from '@/shared/windows/commands';
import ToolsApp from '../ToolsApp.vue';

afterEach(() => {
  document.body.innerHTML = '';
});

it('removes the More command and switches favorite star to the selected tool action', async () => {
  const providers: WindowCommandProvider[] = [];
  const Parent = defineComponent({
    setup() {
      provide(WINDOW_COMMAND_BIND, (provider) => {
        providers.push(provider);
        return () => {};
      });
      return () => h(ToolsApp, { t: defaultT, visible: true, register: vi.fn() });
    },
  });
  const wrapper = mount(Parent, { attachTo: document.body });
  await flushPromises();

  const appEntries = () => {
    const app = providers.find((p) => p.entries().some((e) => e.id === 'view.tools-home'));
    expect(app, 'ToolsApp command provider').toBeTruthy();
    return app!.entries();
  };

  // 首页不显示收藏星标；工具内只有星标，没有“…”按钮。
  expect(appEntries().some((e) => e.id === 'tools.star')).toBe(false);

  await wrapper.get('[data-tool-id="image"]').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('nav[aria-label="图片操作"]').exists()).toBe(true));
  await flushPromises();

  expect(appEntries().some((e) => e.id === 'tools.more')).toBe(false);
  const star = () => appEntries().find((e) => e.id === 'tools.star')!;
  expect(star().icon).toBe('star');
  expect(star().label).toBe('收藏 · 图片裁剪');

  const clickOption = async (label: string) => {
    const btn = wrapper
      .findAll('nav[aria-label="图片操作"] [data-overflow-option]')
      .find((b) => b.text() === label);
    expect(btn, label).toBeTruthy();
    await btn!.trigger('click');
    await flushPromises();
  };

  await clickOption('压缩');
  expect(star().label).toBe('收藏 · 图片压缩');
  expect(star().icon).toBe('star');

  await star().invoke('title');
  await vi.waitFor(() => expect(star().icon).toBe('star-filled'));
  expect(star().label).toBe('取消收藏 · 图片压缩');

  // 切到未收藏的类型星标变空，切回已收藏的“压缩”又变实心。
  await clickOption('圆角');
  expect(star().label).toBe('收藏 · 图片添加圆角');
  expect(star().icon).toBe('star');

  await clickOption('裁剪');
  expect(star().icon).toBe('star');
  await clickOption('压缩');
  expect(star().icon).toBe('star-filled');

  wrapper.unmount();
});
