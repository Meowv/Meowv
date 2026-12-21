import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { expect, it, vi } from 'vitest';
import { DOCK_DEFAULTS } from '@/domain/dock';
import { defaultT } from '@/i18n';
import WindowDock from './WindowDock.vue';

it('reveals from the larger bottom strip without intercepting pointer input', async () => {
  vi.useFakeTimers();
  const wrapper = mount(WindowDock, {
    attachTo: document.body,
    props: { entries: [], preferences: { ...DOCK_DEFAULTS, dockAutoHide: true }, t: defaultT },
  });
  const content = document.createElement('button');
  document.body.append(content);
  const send = (inZone: boolean, buttons = 0) => {
    const event = new PointerEvent('pointermove', {
      bubbles: true,
      cancelable: true,
      pointerType: 'mouse',
      clientX: 40,
      clientY: innerHeight - (inZone ? 20 : 100),
      buttons,
    });
    content.dispatchEvent(event);
    expect(event.target).toBe(content);
    expect(event.defaultPrevented).toBe(false);
  };
  const hidden = () => wrapper.get('[data-dock-tray]').classes().includes('is-hidden');
  try {
    expect(hidden()).toBe(true);
    expect(wrapper.get('.dock-reveal').attributes('tabindex')).toBe('0');
    send(true, 1);
    await vi.advanceTimersByTimeAsync(200);
    expect(hidden()).toBe(true);
    send(true);
    await vi.advanceTimersByTimeAsync(50);
    send(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(hidden()).toBe(true);
    send(true);
    await vi.advanceTimersByTimeAsync(50);
    send(true);
    await vi.advanceTimersByTimeAsync(50);
    expect(hidden()).toBe(false);
    send(false);
    await vi.advanceTimersByTimeAsync(350);
    expect(hidden()).toBe(true);
    await wrapper.get('.dock-reveal').trigger('click');
    await nextTick();
    expect(hidden()).toBe(false);
  } finally {
    wrapper.unmount();
    content.remove();
    vi.useRealTimers();
  }
});

it('关闭图标放大时高光仍跟随指针，拖入和离开时清除', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('hover: hover') }));
  const wrapper = mount(WindowDock, {
    props: {
      entries: [{ key: 'apps', title: 'Apps', icon: 'default' }],
      preferences: { ...DOCK_DEFAULTS, dockMagnification: 1 },
      t: defaultT,
    },
  });
  const tray = wrapper.get<HTMLElement>('[data-dock-tray]').element;
  const bounds = vi
    .spyOn(tray, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(100, 0, 200, 48));
  const move = (clientX: number) =>
    tray.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX }));
  const position = () => tray.style.getPropertyValue('--dock-glint-x');
  try {
    move(155);
    move(219);
    await vi.advanceTimersByTimeAsync(32);
    expect(position()).toBe('19px');
    expect(bounds).toHaveBeenCalledTimes(1);
    move(230);
    await wrapper.setProps({ dropIndex: 0 });
    await vi.advanceTimersByTimeAsync(32);
    expect(position()).toBe('');
    await wrapper.setProps({ dropIndex: undefined });
    move(180);
    await vi.advanceTimersByTimeAsync(32);
    expect(position()).toBe('-20px');
    tray.dispatchEvent(new PointerEvent('pointerleave'));
    expect(position()).toBe('');
  } finally {
    wrapper.unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
