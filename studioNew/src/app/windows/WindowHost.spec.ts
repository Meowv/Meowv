import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { defineComponent, h, nextTick } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import WindowHost from './WindowHost.vue';

const content = defineComponent({ setup: () => () => h('textarea') });
const placement = { initialRect: () => ({ x: 160, y: 90, width: 380, height: 280 }) };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps a non-modal window without Dock metadata outside the tray', async () => {
  const wrapper = mount(WindowHost, {
    global: { plugins: [createPinia()] },
    props: { t: defaultT, resolveWindow: () => ({ title: 'Inspector', component: content }) },
  });
  wrapper.vm.openWindow('inspector', 'Inspector', placement, undefined, { modal: false });
  await nextTick();
  expect(wrapper.find('[data-window-id="inspector"]').isVisible()).toBe(true);
  expect(wrapper.find('[data-window-dock]').exists()).toBe(false);
  wrapper.unmount();
});

it('cancels a pending Dock animation on a rapid restore without remounting window content', async () => {
  const effect = vi.fn();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.matches('[data-dock-item]')) return new DOMRect(300, 680, 44, 44);
    if (this.matches('[data-dock-tray]')) return new DOMRect(280, 670, 80, 64);
    return new DOMRect(160, 90, 380, 280);
  });
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    value: effect.mockImplementation(() => ({ finished: new Promise(() => {}), cancel: vi.fn() })),
  });
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      resolveWindow: () => ({
        title: 'Widget',
        component: content,
        dock: { key: 'widget-item', icon: 'notebook', title: 'Widget' },
      }),
    },
  });
  try {
    wrapper.vm.openWindow('widget', 'Widget', placement, undefined, { modal: false });
    await nextTick();
    const detached = wrapper.get('textarea').element;
    await wrapper.get('[data-window-minimize]').trigger('click');
    expect(wrapper.get('[data-window-id="widget"]').isVisible()).toBe(true);
    expect(wrapper.find('[data-window-minimized]').exists()).toBe(true);
    expect(effect.mock.calls[0]?.[0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ clipPath: expect.stringContaining('polygon(') }),
      ]),
    );
    await wrapper.get('[data-dock-item]').trigger('click');
    expect(wrapper.find('[data-window-minimized]').exists()).toBe(false);
    expect(wrapper.get('textarea').element).toBe(detached);
    expect(effect).toHaveBeenCalledTimes(2);
    expect(effect.mock.results[0]?.value.cancel).toHaveBeenCalledOnce();
    wrapper.vm.closeWindow('widget');
    expect(effect.mock.results[1]?.value.cancel).toHaveBeenCalledOnce();
  } finally {
    wrapper.unmount();
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  }
});
