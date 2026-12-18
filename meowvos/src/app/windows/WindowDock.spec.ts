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
