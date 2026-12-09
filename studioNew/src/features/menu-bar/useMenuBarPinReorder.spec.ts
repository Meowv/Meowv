import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, nextTick, ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { useControlCenterStore } from '@/features/control-center';
import { useMenuBarPinReorder } from './useMenuBarPinReorder';

let reorder: ReturnType<typeof useMenuBarPinReorder>;
let clicks: number;

const Harness = defineComponent({
  setup() {
    const bar = ref<HTMLElement>();
    const zone = ref<HTMLElement>();
    const store = useControlCenterStore();
    reorder = useMenuBarPinReorder(zone, bar);
    return {
      bar,
      zone,
      store,
      removing: reorder.removingId,
      begin: reorder.begin,
      onClick(event: MouseEvent) {
        if (!reorder.suppressClick(event)) clicks++;
      },
    };
  },
  template: `
    <div ref="bar" class="bar">
      <div ref="zone" class="zone">
        <div v-for="id in store.menuBar" :key="id" :data-control-pin="id">
          <button type="button" @pointerdown="begin($event, id)" @click="onClick">{{ id }}</button>
        </div>
      </div>
    </div>
    <span v-if="removing" class="remove-hint">移除</span>
  `,
});

function pointer(type: string, x: number, y: number, init: PointerEventInit = {}) {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    isPrimary: true,
    pointerType: 'mouse',
    button: 0,
    clientX: x,
    clientY: y,
    ...init,
  });
}

function stubLayout(wrapper: VueWrapper) {
  const bar = wrapper.find('.bar').element as HTMLElement;
  Object.defineProperty(bar, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ left: 0, right: 500, top: 0, bottom: 24, width: 500, height: 24 }),
  });
  const zone = wrapper.find('.zone').element as HTMLElement;
  Object.defineProperty(zone, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ left: 0, right: 300, top: 0, bottom: 24, width: 300, height: 24 }),
  });
  wrapper.findAll('[data-control-pin]').forEach((pin, index) => {
    const node = pin.element as HTMLElement;
    Object.defineProperty(node, 'getBoundingClientRect', {
      configurable: true,
      value: () => {
        const match = /translate\(([-\d.]+)px(?:,\s*([-\d.]+)px)?\)/.exec(node.style.transform);
        const dx = match ? Number(match[1]) : 0;
        const dy = match ? Number(match[2] ?? 0) : 0;
        return {
          left: index * 60 + dx,
          right: index * 60 + 40 + dx,
          top: dy,
          bottom: 24 + dy,
          width: 40,
          height: 24,
        };
      },
    });
  });
}

describe('useMenuBarPinReorder', () => {
  let wrapper: VueWrapper;
  let store: ReturnType<typeof useControlCenterStore>;
  const pin = (id: string) => wrapper.find(`[data-control-pin="${id}"]`).element as HTMLElement;
  const button = (id: string) =>
    wrapper.find(`[data-control-pin="${id}"] button`).element as HTMLElement;

  beforeEach(() => {
    setActivePinia(createPinia());
    clicks = 0;
    store = useControlCenterStore();
    store.pin('appearance');
    wrapper = mount(Harness);
    stubLayout(wrapper);
  });

  it('moves the original icon and suppresses the trailing click', async () => {
    button('network').dispatchEvent(pointer('pointerdown', 10, 10, { metaKey: true }));
    window.dispatchEvent(pointer('pointermove', 100, 10));
    await nextTick();
    expect(store.menuBar).toEqual(['battery', 'network', 'appearance']);
    expect(pin('network').style.transform).toBe('translate(90px)');
    expect(pin('network').style.transform).not.toContain('scale');
    expect(pin('network').dataset.menuPinDragging).toBe('');

    window.dispatchEvent(pointer('pointerup', 260, 10));
    await nextTick();
    expect(store.menuBar).toEqual(['battery', 'appearance', 'network']);
    expect(pin('network').style.transform).toBe('');
    expect(pin('network').dataset.menuPinDragging).toBeUndefined();

    button('network').dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 260, clientY: 10 }),
    );
    expect(clicks).toBe(0);
  });

  it('ignores a drag without Meta', () => {
    button('network').dispatchEvent(pointer('pointerdown', 10, 10));
    window.dispatchEvent(pointer('pointermove', 260, 10));
    window.dispatchEvent(pointer('pointerup', 260, 10));

    expect(store.menuBar).toEqual(['network', 'battery', 'appearance']);
    expect(pin('network').style.transform).toBe('');
  });

  it('keeps the order when the Meta drag leaves the pin zone but stays in the bar', () => {
    button('network').dispatchEvent(pointer('pointerdown', 10, 10, { metaKey: true }));
    window.dispatchEvent(pointer('pointermove', 400, 10));
    window.dispatchEvent(pointer('pointerup', 400, 10));

    expect(store.menuBar).toEqual(['network', 'battery', 'appearance']);
    expect(pin('network').style.transform).toBe('');
  });

  it('unpins the icon when it is dragged out of the menu bar', async () => {
    button('network').dispatchEvent(pointer('pointerdown', 10, 10, { metaKey: true }));
    window.dispatchEvent(pointer('pointermove', 150, 80));
    await nextTick();
    expect(wrapper.find('.remove-hint').exists()).toBe(true);

    window.dispatchEvent(pointer('pointerup', 150, 80));
    await nextTick();
    expect(store.menuBar).toEqual(['battery', 'appearance']);
  });
});
