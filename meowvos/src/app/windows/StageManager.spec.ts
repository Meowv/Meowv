import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { defineComponent, h, nextTick, onMounted, onUnmounted } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import WindowHost from './WindowHost.vue';
import { useStageManager } from './useStageManager';
import { useWindowsStore } from './windows';

let mounted = 0;
let unmounted = 0;
const editor = defineComponent({
  setup() {
    onMounted(() => {
      mounted++;
    });
    onUnmounted(() => {
      unmounted++;
    });
    return () =>
      h('div', { class: 'editor-scroll', style: 'overflow:auto;height:100%' }, [
        h('textarea'),
        h('div', { style: 'height:1600px' }, 'Content'),
      ]);
  },
});
const placement = { initialRect: () => ({ x: 216, y: 116, width: 520, height: 410 }) };

function openHost(stageEnabled = true) {
  const pinia = createPinia();
  const windows = useWindowsStore(pinia);
  const view = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [pinia] },
    props: {
      t: defaultT,
      stageEnabled,
      resolveWindow: (window) => ({
        title: window.id,
        component: editor,
        dock: { key: window.id, icon: 'notes', title: window.id },
      }),
    },
  });
  const frame = (id: string) => view.get<HTMLElement>(`[data-window-id="${id}"]`);
  const open = async (id: string, stageManaged = false) => {
    view.vm.openWindow(id, id, placement, id, { modal: stageManaged, stageManaged });
    await nextTick();
    return frame(id);
  };
  return { view, windows, frame, open };
}

beforeEach(() => {
  mounted = unmounted = 0;
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  Reflect.deleteProperty(document, 'elementFromPoint');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('groups a locked companion window with its parent and refuses to detach it', () => {
  const pinia = createPinia();
  const windows = useWindowsStore(pinia);
  windows.stageMode = true;
  windows.open('wallpaper', '壁纸', placement, 'app-wallpaper', {
    modal: false,
    stageManaged: true,
    stageKey: 'app-wallpaper',
  });
  windows.open('wallpaper-detail', '详情', placement, '42', {
    modal: false,
    stageManaged: true,
    stageKey: 'app-wallpaper',
    stageLocked: true,
    parentId: 'wallpaper',
  });
  const stage = useStageManager(windows);
  expect(stage.groups.value).toHaveLength(1);
  expect(stage.groups.value[0]?.windows.map((window) => window.id)).toEqual([
    'wallpaper',
    'wallpaper-detail',
  ]);
  expect(stage.separate(windows.get('wallpaper-detail')!)).toBeUndefined();
  expect(stage.groups.value[0]?.windows).toHaveLength(2);
});

it('keeps the wallpaper detail window overlapping its parent in Stage Manager', async () => {
  const { view, frame } = openHost(true);
  try {
    view.vm.openWindow('wallpaper', '壁纸', placement, 'app-wallpaper', {
      modal: false,
      stageManaged: true,
      stageKey: 'app-wallpaper',
    });
    view.vm.openWindow('wallpaper-detail', '详情', placement, '42', {
      modal: false,
      stageManaged: true,
      stageKey: 'app-wallpaper',
      stageLocked: true,
      parentId: 'wallpaper',
    });
    await nextTick();
    expect(frame('wallpaper').attributes('style')).toContain('left: 216px');
    expect(frame('wallpaper-detail').attributes('style')).toContain('left: 216px');
  } finally {
    view.unmount();
  }
});

it('switches live windows by recency and restores ordinary geometry without remounting', async () => {
  const { view, windows, frame, open } = openHost(false);
  try {
    const a = await open('A');
    const field = a.get<HTMLTextAreaElement>('textarea').element;
    field.value = 'Draft A';
    field.focus();
    const scroll = a.get<HTMLElement>('.editor-scroll').element;
    scroll.scrollTop = 147;
    windows.setRect('A', { x: 63, y: 71, width: 510, height: 400 });
    await open('B');
    const stored = { ...windows.get('A')!.rect };
    await view.setProps({ stageEnabled: true });
    expect(a.attributes('data-stage-view')).toBe('thumbnail');
    expect(a.attributes()).toHaveProperty('inert');
    expect(frame('B').attributes('data-stage-view')).toBe('workspace');
    expect(a.element.style.transform).toContain('perspective');
    await view.get('[data-stage-group="window:A"]').trigger('click');
    expect(a.attributes('data-stage-view')).toBe('workspace');
    expect(a.get('textarea').element).toBe(field);
    expect(field.value).toBe('Draft A');
    expect(scroll.scrollTop).toBe(147);
    expect(document.activeElement).toBe(field);
    await open('C');
    expect(
      view.findAll('[data-stage-group]').map((button) => button.attributes('data-stage-group')),
    ).toEqual(['window:A', 'window:B']);
    await view.get('[data-dock-item="A"]').trigger('click');
    expect(a.attributes('data-stage-view')).toBe('workspace');
    expect(
      view.findAll('[data-stage-group]').map((button) => button.attributes('data-stage-group')),
    ).toEqual(['window:C', 'window:B']);
    await view.setProps({ stageEnabled: false });
    expect(view.find('[data-stage-rail]').exists()).toBe(false);
    expect(a.element.style.left).toBe(`${stored.x}px`);
    expect(a.element.style.width).toBe(`${stored.width}px`);
    expect(a.attributes('inert')).toBeUndefined();
    expect(windows.get('A')!.rect).toEqual(stored);
    expect(mounted).toBe(3);
    expect(unmounted).toBe(0);
    view.vm.closeWindow('A');
    await nextTick();
    expect(unmounted).toBe(1);
  } finally {
    view.unmount();
  }
});

it('groups by dragging a recent application into the workspace, switches the group, and drags a window out', async () => {
  const { view, open, frame } = openHost();
  try {
    await open('A');
    await open('B');
    const source = view.get('[data-stage-group="window:A"]');
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn(() => frame('B').element),
    });
    await source.trigger('pointerdown', {
      pointerId: 17,
      isPrimary: true,
      button: 0,
      clientX: 50,
      clientY: 100,
    });
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 17,
        clientX: 650,
        clientY: 330,
        cancelable: true,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 17, clientX: 650, clientY: 330 }),
    );
    await nextTick();
    expect(view.findAll('[data-stage-view="workspace"]')).toHaveLength(2);
    expect(mounted).toBe(2);
    await open('C');
    const group = view.get('[data-stage-count="2"]');
    await group.trigger('keydown', { key: 'Enter', shiftKey: false });
    // The synthetic key event does not create a click, activate the same button directly.
    await group.trigger('click');
    expect(frame('A').attributes('data-stage-view')).toBe('workspace');
    expect(frame('B').attributes('data-stage-view')).toBe('workspace');
    expect(frame('C').attributes('data-stage-view')).toBe('thumbnail');

    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn(() => view.get('[data-stage-rail]').element),
    });
    await frame('A').get('[data-window-header]').trigger('pointerdown', {
      pointerId: 18,
      isPrimary: true,
      button: 0,
      clientX: 500,
      clientY: 80,
    });
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 18,
        clientX: 20,
        clientY: 500,
        cancelable: true,
      }),
    );
    await nextTick();
    expect(view.get('[data-stage-rail]').classes()).toContain('pointer-events-auto');
    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 18, clientX: 20, clientY: 500 }),
    );
    await nextTick();
    expect(view.findAll('[data-stage-view="workspace"]')).toHaveLength(1);
    expect(frame('A').attributes('data-stage-view')).toBe('thumbnail');
    expect(frame('B').attributes('data-stage-view')).toBe('workspace');
    expect(unmounted).toBe(0);
  } finally {
    view.unmount();
  }
});

it('hides and reveals recents, follows Dock minimization, and preserves modal isolation', async () => {
  const { view, open, frame, windows } = openHost();
  try {
    await open('A');
    await open('B');
    const rail = view.get<HTMLElement>('[data-stage-rail]');
    expect(rail.classes()).not.toContain('pointer-events-auto');
    expect(rail.get('.stage-item').classes()).toContain('pointer-events-auto');
    const badge = rail.get('.stage-app-badge').element;
    const close = rail.get('[data-stage-close]').element;
    const name = rail.get('.stage-name').element;
    await view.setProps({ stageAutoHide: true });
    expect(rail.attributes()).toHaveProperty('inert');
    expect(rail.element.style.opacity).toBe('0');
    expect(rail.get('.stage-item').classes()).not.toContain('pointer-events-auto');
    expect(rail.element.style.transform).toContain('translateX');
    await view.get('[data-stage-reveal]').trigger('pointerenter', { pointerType: 'mouse' });
    await vi.waitFor(() => expect(rail.attributes('inert')).toBeUndefined());
    expect(rail.element.style.opacity).toBe('1');
    expect(rail.element.style.transform).toBe('none');
    await rail.trigger('pointerleave', { pointerType: 'mouse' });
    await vi.waitFor(() => expect(rail.attributes()).toHaveProperty('inert'));
    expect(rail.element.style.opacity).toBe('0');
    expect(rail.element.style.transform).toContain('translateX');
    expect(rail.get('.stage-app-badge').element).toBe(badge);
    expect(rail.get('[data-stage-close]').element).toBe(close);
    expect(rail.get('.stage-name').element).toBe(name);
    expect(mounted).toBe(2);
    expect(unmounted).toBe(0);

    await frame('B').get('[data-window-minimize]').trigger('click');
    expect(frame('B').isVisible()).toBe(false);
    await view.get('[data-dock-item="B"]').trigger('click');
    expect(frame('B').attributes('data-stage-view')).toBe('workspace');
    view.vm.openWindow('auth', 'Auth', placement);
    await nextTick();
    expect(windows.activeModal?.id).toBe('auth');
    expect(view.get('[data-window-dock]').attributes()).toHaveProperty('inert');
    expect(view.get('[data-stage-rail]').element.closest('[inert]')).toBeTruthy();
    view.vm.closeWindow('auth');
    await nextTick();
    view.vm.minimizeDesktopWindows();
    await nextTick();
    expect(view.findAll('[data-stage-view="workspace"]')).toHaveLength(0);
    expect(windows.visible.map(({ id }) => id)).toEqual(['A', 'B']);
    await view.get('[data-dock-item="A"]').trigger('click');
    expect(frame('A').attributes('data-stage-view')).toBe('workspace');
  } finally {
    view.unmount();
  }
});

it.each(['pointercancel', 'blur', 'Escape', 'outside', 'group'])(
  'moves thumbnail decorations together and restores them after %s',
  async (ending) => {
    const { view, open, frame } = openHost();
    try {
      const a = await open('A');
      const field = a.get<HTMLTextAreaElement>('textarea').element;
      field.value = 'Dragged draft';
      await open('B');
      const source = view.get('[data-stage-group="window:A"]');
      const row = source.element.closest('.stage-item')!;
      await view.setProps({ stageAutoHide: true });
      await view.get('[data-stage-reveal]').trigger('pointerenter', { pointerType: 'mouse' });
      await vi.waitFor(() =>
        expect(view.get('[data-stage-rail]').attributes('inert')).toBeUndefined(),
      );
      row.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      await nextTick();
      const decoration = row.querySelector<HTMLElement>('.stage-decoration')!;
      const close = decoration.querySelector('[data-stage-close]');
      const badge = decoration.querySelector('.stage-app-badge');
      const name = decoration.querySelector('.stage-name');
      const thumbnailTransform = a.element.style.transform;
      const targetStyle = source.attributes('style');
      Object.defineProperty(document, 'elementFromPoint', {
        configurable: true,
        value: vi.fn(() => (ending === 'group' ? frame('B').element : document.body)),
      });
      await source.trigger('pointerdown', {
        pointerId: 23,
        isPrimary: true,
        button: 0,
        clientX: 50,
        clientY: 100,
      });
      for (const [dx, dy] of [
        [100, 50],
        [600, 230],
      ] as const) {
        window.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 23,
            clientX: 50 + dx,
            clientY: 100 + dy,
            cancelable: true,
          }),
        );
        await nextTick();
        expect(decoration.style.transform).toContain(`translate3d(${dx}px, ${dy}px, 0`);
        expect(a.element.style.transform).toContain(`translate3d(${dx}px, ${dy}px, 0`);
        expect(a.element.style.transform).toContain(thumbnailTransform);
      }
      row.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
      await view.get('[data-stage-rail]').trigger('pointerleave', { pointerType: 'mouse' });
      await new Promise((resolve) => setTimeout(resolve, 180));
      await nextTick();
      expect(decoration.closest('[data-stage-rail]')).toBeNull();
      expect(decoration.classList.contains('is-emphasized')).toBe(true);
      expect(decoration.hasAttribute('inert')).toBe(true);
      expect(decoration.contains(close)).toBe(true);
      expect(decoration.contains(badge)).toBe(true);
      expect(decoration.contains(name)).toBe(true);
      expect(source.attributes('style')).toBe(targetStyle);
      expect(source.element.closest('[data-stage-rail]')).toBeTruthy();
      expect(
        Number(view.get<HTMLElement>('[data-stage-rail]').element.parentElement!.style.zIndex),
      ).toBeGreaterThan(Number(a.element.style.zIndex));
      expect(view.get('[data-stage-rail]').attributes('inert')).toBeUndefined();
      if (ending === 'Escape') {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      } else if (ending === 'blur') {
        window.dispatchEvent(new Event('blur'));
      } else {
        window.dispatchEvent(
          new PointerEvent(ending === 'pointercancel' ? ending : 'pointerup', {
            pointerId: 23,
            clientX: 650,
            clientY: ending === 'outside' ? 35 : 330,
          }),
        );
      }
      await nextTick();
      expect(view.find('.stage-decoration[inert]').exists()).toBe(false);
      if (ending === 'group') {
        expect(view.findAll('[data-stage-view="workspace"]')).toHaveLength(2);
        expect(view.find('[data-stage-group="window:A"]').exists()).toBe(false);
      } else {
        expect(decoration.parentElement).toBe(row);
        expect(decoration.style.transform).toBe('');
        expect(row.querySelector('[data-stage-close]')).toBe(close);
        expect(a.element.style.transform).toBe(thumbnailTransform);
      }
      expect(a.get('textarea').element).toBe(field);
      expect(field.value).toBe('Dragged draft');
      expect(mounted).toBe(2);
      expect(unmounted).toBe(0);
    } finally {
      view.unmount();
    }
  },
);

it('restores a stage-managed modal to a modal when Stage Manager is turned off', async () => {
  const { view, open, windows } = openHost();
  try {
    await open('legacy-modal', true);
    expect(windows.activeModal).toBeUndefined();
    expect(view.get('[data-window-id="legacy-modal"]').attributes('data-stage-view')).toBe(
      'workspace',
    );
    await view.setProps({ stageEnabled: false });
    expect(windows.activeModal?.id).toBe('legacy-modal');
    expect(view.find('[data-window-backdrop]').exists()).toBe(true);
    expect(mounted).toBe(1);
    expect(unmounted).toBe(0);
  } finally {
    view.unmount();
  }
});

it('reveals thumbnail controls on hover and closes only the targeted window while leaving the active editor mounted', async () => {
  const { view, open, frame } = openHost();
  try {
    const a = await open('A');
    const savedElement = a.get('textarea').element;
    const b = await open('B');
    const activeElement = b.get('textarea').element;
    const target = view.get('[data-stage-group="window:A"]');
    const row = target.element.closest('.stage-item')!;
    row.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await nextTick();
    expect(row.classList.contains('is-emphasized')).toBe(true);
    expect(a.element.style.transform).toContain('rotateY(0deg)');
    expect(row.querySelector('.stage-app-badge img')?.getAttribute('src')).toContain('notes');
    await view.get('[data-stage-close="window:A"]').trigger('click');
    expect(savedElement.isConnected).toBe(false);
    expect(frame('B').get('textarea').element).toBe(activeElement);
    expect(view.find('[data-dock-item="A"]').exists()).toBe(false);
    expect(frame('B').attributes('data-stage-view')).toBe('workspace');
    expect(unmounted).toBe(1);
  } finally {
    view.unmount();
  }
});

it('hides the stage rail while a true fullscreen window is in front', async () => {
  const { view, open, windows } = openHost(true);
  try {
    await open('notes-a', true);
    await open('notes-b', true);
    view.vm.openWindow(
      'notes-c',
      'notes-c',
      { ...placement, maximizeToFullscreen: true },
      'notes-c',
      { modal: true, stageManaged: true },
    );
    await nextTick();
    expect(view.find('[data-stage-reveal]').exists()).toBe(true);
    expect(view.get('[data-stage-rail]').attributes('aria-hidden')).toBeUndefined();

    windows.setFullscreen('notes-c', true);
    windows.setFlushFullscreen('notes-c', true);
    await nextTick();
    expect(view.find('[data-stage-reveal]').exists()).toBe(false);
    expect(view.get('[data-stage-rail]').attributes('aria-hidden')).toBe('true');
    expect(view.get('[data-stage-rail]').attributes('style')).toContain('opacity: 0');

    windows.setFullscreen('notes-c', false);
    await nextTick();
    expect(view.find('[data-stage-reveal]').exists()).toBe(true);
    expect(view.get('[data-stage-rail]').attributes('style')).toContain('opacity: 1');
  } finally {
    view.unmount();
  }
});

it('drops a pending stage reveal when fullscreen hides the rail', async () => {
  vi.useFakeTimers();
  const { view, open, windows } = openHost(true);
  try {
    await view.setProps({ stageAutoHide: true });
    await open('notes-a', true);
    await open('notes-b', true);
    view.vm.openWindow(
      'notes-c',
      'notes-c',
      { ...placement, maximizeToFullscreen: true },
      'notes-c',
      { modal: true, stageManaged: true },
    );
    await nextTick();
    view
      .get('[data-stage-reveal]')
      .element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));

    windows.setFullscreen('notes-c', true);
    windows.setFlushFullscreen('notes-c', true);
    await nextTick();
    vi.advanceTimersByTime(200);
    windows.setFullscreen('notes-c', false);
    await nextTick();
    expect(view.get('[data-stage-rail]').attributes('aria-hidden')).toBe('true');
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});
