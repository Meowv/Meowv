import { DOCK_DEFAULTS, dockMetrics } from '@/domain/dock';
import { SETTINGS_APP_ID } from '@/domain/systemApps';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { defineComponent, h, nextTick } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import { featureWindow } from '@/app/registry';
import { deepActiveElement } from '@/shared/windows/popupFocus';
import { useWindowsStore } from './windows';
import WindowHost from './WindowHost.vue';
import { createGenieRenderer, type GenieMotion } from './genieMotion';

vi.mock('./genieMotion', () => ({ createGenieRenderer: vi.fn() }));

const content = defineComponent({ setup: () => () => h('textarea') });
const placement = { initialRect: () => ({ x: 160, y: 90, width: 380, height: 280 }) };

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(createGenieRenderer).mockReset();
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

it('关闭窗口后把焦点还给打开它的元素', async () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.focus();

  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: { t: defaultT, resolveWindow: () => ({ title: 'Inspector', component: content }) },
  });
  try {
    wrapper.vm.openWindow('inspector', 'Inspector', placement, undefined, { modal: false });
    await nextTick();
    trigger.blur();
    wrapper.vm.closeWindow('inspector');
    await nextTick();
    expect(document.activeElement).toBe(trigger);
  } finally {
    wrapper.unmount();
    trigger.remove();
  }
});

it('restores the exact nested shadow control after switching windows and dismissing a modal', async () => {
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      resolveWindow: (window) => ({ title: window.title, component: content }),
    },
  });
  try {
    wrapper.vm.openWindow('board', 'Board', placement, undefined, { modal: false });
    await nextTick();
    const canvas = document.createElement('div');
    const editor = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('input');
    canvas.attachShadow({ mode: 'open' }).append(editor);
    editor.attachShadow({ mode: 'open' }).append(first, second);
    wrapper.get('[data-window-id="board"]').element.append(canvas);
    first.focus();
    second.focus();
    expect(deepActiveElement()).toBe(second);

    wrapper.vm.openWindow('inspector', 'Inspector', placement, undefined, { modal: false });
    await nextTick();
    expect(deepActiveElement()).toBe(wrapper.get('[data-window-id="inspector"]').element);
    wrapper.vm.activateWindow('board');
    await nextTick();
    expect(deepActiveElement()).toBe(second);

    wrapper.vm.openWindow('modal', 'Modal', placement);
    await nextTick();
    expect(wrapper.get('[data-window-id="board"]').attributes()).toHaveProperty('inert');
    wrapper.vm.closeWindow('modal');
    await nextTick();
    expect(deepActiveElement()).toBe(second);

    wrapper.vm.openWindow('modal', 'Modal', placement);
    await nextTick();
    editor.inert = true;
    editor.setAttribute('inert', '');
    wrapper.vm.closeWindow('modal');
    await nextTick();
    expect(deepActiveElement()).toBe(wrapper.get('[data-window-id="board"]').element);
  } finally {
    wrapper.unmount();
  }
});

it('only gives Preview foreground while it is the interactive, active window', async () => {
  const entry = featureWindow('preview')!;
  const context = vi.spyOn(entry, 'context');
  const component = entry.component;
  entry.component = content as typeof entry.component;
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      dockPreferences: { ...DOCK_DEFAULTS, dockMinimizeEffect: 'off', dockBounce: false },
      resolveWindow: (instance) =>
        instance.id === 'preview'
          ? undefined
          : {
              title: 'Inspector',
              component: content,
              dock: { key: 'inspector', title: 'Inspector', icon: 'notes' },
            },
    },
  });
  try {
    wrapper.vm.openFeatureWindow('preview');
    await nextTick();
    const isForeground = context.mock.lastCall?.[0].isForeground;
    expect(isForeground?.()).toBe(true);
    expect(context.mock.results.at(-1)?.value.props.isForeground).toBe(isForeground);

    wrapper.vm.openWindow('inspector', 'Inspector', placement, undefined, { modal: false });
    await nextTick();
    expect(isForeground?.()).toBe(false);
    expect(wrapper.get('[data-window-id="preview"]').attributes('inert')).toBeUndefined();

    wrapper.vm.activateWindow('preview');
    await nextTick();
    expect(isForeground?.()).toBe(true);

    wrapper.vm.openWindow('modal', 'Modal', placement);
    await nextTick();
    expect(isForeground?.()).toBe(false);
    wrapper.vm.closeWindow('modal');
    await nextTick();
    expect(isForeground?.()).toBe(true);

    for (const prop of ['inert', 'suspended', 'dockDisabled'] as const) {
      await wrapper.setProps({ [prop]: true });
      expect(isForeground?.()).toBe(false);
      await wrapper.setProps({ [prop]: false });
      expect(isForeground?.()).toBe(true);
    }

    await wrapper.setProps({ stageEnabled: true });
    wrapper.vm.activateWindow('inspector');
    await nextTick();
    expect(isForeground?.()).toBe(false);
    expect(wrapper.get('[data-window-id="preview"]').attributes('data-stage-view')).toBe(
      'thumbnail',
    );
    wrapper.vm.activateWindow('preview');
    await nextTick();
    expect(isForeground?.()).toBe(true);

    wrapper.vm.minimizeDesktopWindows();
    await nextTick();
    expect(isForeground?.()).toBe(false);
  } finally {
    wrapper.unmount();
    entry.component = component;
  }
});

it('Dock 的隐藏和退出会作用于同一应用的所有窗口', async () => {
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      dockPreferences: { ...DOCK_DEFAULTS, dockMinimizeEffect: 'off', dockBounce: false },
      resolveWindow: (window) => ({
        title: window.title,
        component: content,
        dock: { key: 'shared-app', icon: 'notes', title: window.title },
      }),
    },
  });
  const windows = useWindowsStore();
  try {
    wrapper.vm.openWindow('app-one', 'One', placement, undefined, { modal: false });
    wrapper.vm.openWindow('app-two', 'Two', placement, undefined, { modal: false });
    await nextTick();
    const dock = wrapper.get('[data-dock-item="shared-app"]');
    const menuItem = (label: string) =>
      wrapper
        .get('[data-dock-menu]')
        .findAll('[role="menuitem"]')
        .find((item) => item.text() === label)!;
    await dock.trigger('contextmenu');
    expect(
      wrapper
        .get('[data-dock-menu]')
        .findAll('[role="menuitem"]')
        .map((item) => item.text()),
    ).toEqual([defaultT('window.hide'), defaultT('window.quit')]);

    await menuItem(defaultT('window.hide')).trigger('click');
    await nextTick();
    expect(windows.get('app-one')?.minimized).toBe(true);
    expect(windows.get('app-two')?.minimized).toBe(true);

    await dock.trigger('click');
    await nextTick();
    expect(windows.get('app-one')?.minimized).toBe(false);
    expect(windows.get('app-two')?.minimized).toBe(false);

    await dock.trigger('contextmenu');
    await menuItem(defaultT('window.quit')).trigger('click');
    await flushPromises();
    expect(windows.isOpen('app-one')).toBe(false);
    expect(windows.isOpen('app-two')).toBe(false);
  } finally {
    wrapper.unmount();
  }
});

it('reverses the same Genie layer and commits the minimized state after it finishes', async () => {
  let finish!: () => void;
  let showSource!: (visible: boolean) => void;
  const reverse = vi.fn();
  const animate = vi.fn(
    async (
      host: HTMLElement,
      element: HTMLElement,
      _from: DOMRect,
      _to: DOMRect,
      _restoring: boolean,
      _signal: AbortSignal,
      handoff: () => boolean,
      setSourceVisible: (visible: boolean) => void,
      complete: () => void,
    ): Promise<GenieMotion> => {
      finish = complete;
      showSource = setSourceVisible;
      const layer = document.createElement('canvas');
      layer.className = 'meowv-os-genie-motion';
      if (handoff()) host.append(layer);
      return { reverse, cancel: () => layer.remove() };
    },
  );
  vi.mocked(createGenieRenderer).mockReturnValue({ animate, dispose: vi.fn(), unavailable: false });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.matches('[data-dock-item], .window-dock-icon')) return new DOMRect(300, 680, 44, 44);
    if (this.matches('[data-dock-tray]')) return new DOMRect(280, 670, 80, 64);
    return new DOMRect(160, 90, 380, 280);
  });
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      dockPreferences: { ...DOCK_DEFAULTS, dockMinimizeEffect: 'genie', dockBounce: false },
      resolveWindow: () => ({
        title: 'Widget',
        component: content,
        dock: { key: 'widget-item', icon: 'notes', title: 'Widget' },
      }),
    },
  });
  try {
    wrapper.vm.openWindow('widget', 'Widget', placement, undefined, { modal: false });
    await nextTick();
    const detached = wrapper.get('textarea').element;
    await wrapper.get('[data-window-minimize]').trigger('click');
    expect(wrapper.get('[data-window-id="widget"]').isVisible()).toBe(true);
    expect(wrapper.find('[data-window-minimized]').exists()).toBe(false);
    expect(wrapper.find('[data-window-motion-hidden]').exists()).toBe(true);
    const motion = wrapper.get('.meowv-os-genie-motion').element;
    await wrapper.get('[data-dock-item]').trigger('click');
    expect(wrapper.find('[data-window-minimized]').exists()).toBe(false);
    expect(wrapper.get('[data-window-id="widget"] textarea').element).toBe(detached);
    expect(wrapper.get('.meowv-os-genie-motion').element).toBe(motion);
    expect(reverse).toHaveBeenCalledOnce();
    finish();
    await flushPromises();
    expect(wrapper.find('[data-window-motion-hidden]').exists()).toBe(false);
    expect(wrapper.find('.meowv-os-genie-motion').exists()).toBe(false);

    await wrapper.get('[data-window-minimize]').trigger('click');
    finish();
    await flushPromises();
    expect(wrapper.find('[data-window-minimized]').exists()).toBe(true);
    expect(wrapper.find('.meowv-os-genie-motion').exists()).toBe(false);

    await wrapper.get('[data-dock-item]').trigger('click');
    expect(wrapper.find('.meowv-os-genie-motion').exists()).toBe(true);
    expect(wrapper.find('[data-window-motion-hidden]').exists()).toBe(true);
    showSource(true);
    await nextTick();
    expect(wrapper.find('[data-window-motion-hidden]').exists()).toBe(false);
    expect(wrapper.get('[data-window-id="widget"]').attributes()).toHaveProperty('inert', '');
    expect(wrapper.find('.meowv-os-genie-motion').exists()).toBe(true);
    wrapper.vm.closeWindow('widget');
    expect(wrapper.find('.meowv-os-genie-motion').exists()).toBe(false);
    finish();
    await flushPromises();
    expect(wrapper.find('[data-window-id="widget"]').exists()).toBe(false);
  } finally {
    wrapper.unmount();
  }
});

it('opens note details at their initial size and toggles the green light to true fullscreen', async () => {
  const definition = featureWindow('note-detail');
  expect(definition).toBeDefined();
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: { t: defaultT, stageEnabled: true },
  });
  try {
    expect(wrapper.vm.openFeatureWindow('note-detail', 'note-1')).toBe(true);
    await nextTick();
    const windows = useWindowsStore();
    const instance = windows.get('note-detail:note-1')!;
    const initial = definition!.placement.initialRect(windows.viewport);
    expect(initial.width).toBe(640);
    expect(initial.height).toBe(480);
    expect(instance.fullscreen).toBe(false);
    expect(instance.flush).toBe(false);
    expect(instance.rect).toEqual(initial);
    expect(instance.restored).toBeNull();
    expect(definition!.placement.stageManaged).toBeUndefined();
    expect(definition!.placement.pinned).toBe(true);
    expect(definition!.placement.maximizeToFullscreen).toBe(true);
    expect(instance.stageManaged).toBe(true);
    expect(instance.pinned).toBe(true);

    const frame = wrapper.get('[data-window-id="note-detail:note-1"]');
    expect(frame.attributes('data-stage-view')).toBe('workspace');
    const green = frame.get('[data-window-fullscreen]');
    expect(green.attributes('aria-label')).toBe(defaultT('window.fullscreen'));
    await green.trigger('click');
    expect(instance.fullscreen).toBe(true);
    expect(instance.flush).toBe(true);
    expect(frame.attributes('style')).toContain('height: 100vh');
    expect(green.attributes('aria-label')).toBe(defaultT('window.restore'));
    await green.trigger('click');
    expect(instance.fullscreen).toBe(false);
    expect(instance.flush).toBe(false);
    expect(frame.attributes('data-stage-view')).toBe('workspace');
    expect(instance.rect).toEqual(initial);
  } finally {
    wrapper.unmount();
  }
});

it.each(['apps', 'music', 'radio'])('maximizes %s with fullscreen appearance', async (id) => {
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: { t: defaultT },
  });
  try {
    expect(wrapper.vm.openFeatureWindow(id)).toBe(true);
    await nextTick();
    const instance = useWindowsStore().get(id)!;
    expect(instance.placement.maximizeToFullscreen).toBe(true);
    const frame = wrapper.get(`[data-window-id="${id}"]`);
    const green = frame.get('[data-window-fullscreen]');
    expect(green.attributes('aria-label')).toBe(defaultT('window.fullscreen'));
    await green.trigger('click');
    expect(instance.fullscreen).toBe(true);
    expect(instance.flush).toBe(true);
    expect(frame.attributes('data-app-window-flush')).toBe('');
    expect(frame.classes()).toContain('rounded-none');
    expect(green.attributes('aria-label')).toBe(defaultT('window.restore'));
  } finally {
    wrapper.unmount();
  }
});

it('opens Settings with its own navigation and restores the same page from the Dock', async () => {
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      dockPins: [{ key: SETTINGS_APP_ID, title: '设置', icon: 'settings' }],
      dockPreferences: { ...DOCK_DEFAULTS, dockMinimizeEffect: 'off', dockBounce: false },
    },
  });
  try {
    expect(wrapper.vm.openFeatureWindow('settings')).toBe(true);
    await vi.waitFor(() => expect(wrapper.find('.settings-header').exists()).toBe(true), {
      timeout: 4000,
    });
    expect(wrapper.find('[data-window-backdrop]').exists()).toBe(false);
    const general = wrapper
      .findAll('.settings-nav-item')
      .find((item) => item.text() === defaultT('settings.tab.general'));
    expect(general).toBeDefined();
    await general!.trigger('click');
    expect(wrapper.get('[data-settings-page]').attributes('data-settings-page')).toBe('general');
    expect(wrapper.findAll('.settings-theme-color')).toHaveLength(8);
    expect(wrapper.get('.settings-theme-color[aria-pressed="true"]').attributes('aria-label')).toBe(
      '绿色',
    );
    await wrapper.get('.settings-theme-color[aria-label="紫色"]').trigger('click');
    await vi.waitFor(() =>
      expect(
        wrapper.get('.settings-theme-color[aria-pressed="true"]').attributes('aria-label'),
      ).toBe('紫色'),
    );
    expect(wrapper.get('[data-dock-window="settings"] .window-dock-running').classes()).toContain(
      'bg-[var(--meowv-os-accent)]',
    );
    await wrapper.get('[data-window-minimize]').trigger('click');
    expect(wrapper.find('[data-window-minimized]').exists()).toBe(true);
    await wrapper.get('[data-dock-window="settings"]').trigger('click');
    expect(wrapper.find('[data-window-minimized]').exists()).toBe(false);
    expect(wrapper.get('[data-settings-page]').attributes('data-settings-page')).toBe('general');
    wrapper.vm.openFeatureWindow('settings', 'profile:1');
    await flushPromises();
    expect(wrapper.get('[data-settings-page]').attributes('data-settings-page')).toBe('profile');
    await wrapper.get('.settings-content .meowv-os-primary-button').trigger('click');
    expect(wrapper.find('[data-window-id="auth"]').exists()).toBe(true);
    expect(wrapper.find('[data-window-id="settings"]').exists()).toBe(true);
  } finally {
    wrapper.unmount();
  }
});

it('tracks the foreground app separately from pinned windows and Stage Manager thumbnails', async () => {
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      stageEnabled: true,
      menuBarInset: 36,
      resolveWindow: () => ({ title: 'Dynamic window title', component: content }),
    },
  });
  const windows = useWindowsStore();
  try {
    expect(wrapper.vm.activeApp).toBeUndefined();
    wrapper.vm.openWindow('calendar', '2026 年 12 月', placement, undefined, { modal: false });
    wrapper.vm.openWindow('note-1', 'Work notes', { ...placement, pinned: true }, undefined, {
      modal: false,
      featureId: 'note-detail',
    });
    await nextTick();
    expect(wrapper.vm.activeApp?.id).toBe('app-notes');
    expect(wrapper.get('[data-window-id="calendar"]').attributes('data-stage-view')).toBe(
      'thumbnail',
    );

    await wrapper.get('[data-stage-group]').trigger('keydown', { key: 'Enter', shiftKey: true });
    const calendar = wrapper.get('[data-window-id="calendar"]');
    expect(calendar.attributes('data-stage-view')).toBe('workspace');
    const calendarZ = windows.get('calendar')?.z;
    calendar.get('textarea').element.focus();
    await nextTick();
    expect(wrapper.vm.activeApp?.id).toBe('app-calendar');
    expect(windows.get('calendar')?.z).toBe(calendarZ);
    wrapper.vm.closeWindow('calendar');
    await nextTick();
    expect(wrapper.vm.activeApp?.id).toBe('app-notes');

    wrapper.vm.minimizeDesktopWindows();
    await nextTick();
    expect(wrapper.vm.activeApp).toBeUndefined();
    expect(windows.get('note-1')?.minimized).toBe(false);
    wrapper.vm.activateWindow('note-1');
    await nextTick();
    expect(wrapper.vm.activeApp?.id).toBe('app-notes');

    await wrapper.setProps({ stageEnabled: false });
    const note = windows.get('note-1')!;
    const initial = { ...note.rect };
    windows.setFullscreen(note.id, true);
    expect(note.rect.y).toBe(36);
    windows.setFlushFullscreen(note.id, true);
    expect(note.rect.y).toBe(0);
    await nextTick();
    expect(wrapper.vm.trueFullscreen).toBe(true);
    windows.setFullscreen(note.id, false);
    expect(note.rect).toEqual(initial);
  } finally {
    wrapper.unmount();
  }
});

it('checks beforeClose before exit animation and preserves a cancelled window', async () => {
  const beforeClose = vi.fn(async () => false);
  const wrapper = mount(WindowHost, {
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      resolveWindow: () => ({ title: 'Draft', component: content, beforeClose, exitAnimation: 1 }),
    },
  });
  try {
    wrapper.vm.openWindow('draft', 'Draft', placement);
    await nextTick();
    await wrapper.get('[data-window-close]').trigger('click');
    await flushPromises();
    expect(beforeClose).toHaveBeenCalledOnce();
    expect(useWindowsStore().isOpen('draft')).toBe(true);
    beforeClose.mockResolvedValueOnce(true);
    await wrapper.get('[data-window-close]').trigger('click');
    await vi.waitFor(() => expect(useWindowsStore().isOpen('draft')).toBe(false));
  } finally {
    wrapper.unmount();
  }
});

it('maximizes only on a title drag released over the menu bar and restores the floating window', async () => {
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      menuBarInset: 28,
      dockPins: [{ key: SETTINGS_APP_ID, title: '设置', icon: 'settings' }],
      resolveWindow: () => ({ title: 'Example', component: content, flushFullscreen: true }),
    },
  });
  const windows = useWindowsStore();
  const pointer = (type: string, clientY: number) =>
    new PointerEvent(type, {
      pointerId: 1,
      isPrimary: true,
      button: 0,
      clientX: 500,
      clientY,
      bubbles: true,
    });
  try {
    windows.setViewport({ width: 1300, height: 800 });
    wrapper.vm.openWindow(
      'example',
      'Example',
      { ...placement, maximizable: true, maximizeToFullscreen: true },
      undefined,
      { modal: false },
    );
    await nextTick();
    const instance = windows.get('example')!;
    const frame = wrapper.get('[data-window-id="example"]');
    const drag = async (end: number, cancel = false) => {
      frame
        .get('[data-window-header]')
        .element.dispatchEvent(pointer('pointerdown', instance.rect.y + 20));
      window.dispatchEvent(pointer('pointermove', 10));
      await nextTick();
      expect(wrapper.find('[data-maximize-preview]').exists()).toBe(instance.placement.maximizable);
      window.dispatchEvent(pointer('pointermove', end));
      await nextTick();
      if (end > 28) expect(wrapper.find('[data-maximize-preview]').exists()).toBe(false);
      window.dispatchEvent(pointer(cancel ? 'pointercancel' : 'pointerup', end));
      // 等拖动结束当轮的合成点击拦截解除，再模拟下一次独立操作。
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(wrapper.find('[data-maximize-preview]').exists()).toBe(false);
    };
    await drag(32);
    expect(instance.maximizedFrom).toBeUndefined();
    await drag(10, true);
    expect(instance.maximizedFrom).toBeUndefined();
    instance.placement.maximizable = false;
    await nextTick();
    await drag(10);
    expect(instance.maximizedFrom).toBeUndefined();
    instance.placement.maximizable = true;
    windows.setRect('example', { x: 200, y: 140, width: 600, height: 400 });
    await nextTick();
    const original = { ...instance.rect };
    await drag(10);
    expect(instance.rect).toEqual({ x: 8, y: 32, width: 1284, height: 760 });
    expect(instance.fullscreen).toBe(false);
    expect(wrapper.vm.trueFullscreen).toBe(false);
    expect(wrapper.get('[data-dock-tray]').classes()).toContain('is-hidden');
    expect(frame.attributes('style')).toContain('height: 760px');
    expect(frame.classes()).not.toContain('rounded-none');
    windows.setViewport({ width: 1200, height: 740 });
    await wrapper.setProps({ menuBarInset: 36 });
    expect(instance.rect).toEqual({ x: 8, y: 40, width: 1184, height: 692 });
    await frame.get('[data-window-fullscreen]').trigger('click');
    expect(instance.rect).toEqual(original);
    await drag(10);
    await drag(180);
    expect(instance.maximizedFrom).toBeUndefined();
    expect(instance.rect).toMatchObject({ y: 160, width: 600, height: 400 });
    expect(instance.rect.x).toBeCloseTo(500 - (492 / 1184) * 600);
  } finally {
    wrapper.unmount();
  }
});

it('allows dragging past the Dock while keeping the title bar reachable', async () => {
  vi.stubGlobal('innerWidth', 1300);
  vi.stubGlobal('innerHeight', 800);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.matches('[data-window-dock]') ? new DOMRect(0, 742, 1300, 46) : new DOMRect();
  });
  const wrapper = mount(WindowHost, {
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      menuBarInset: 28,
      dockPins: [{ key: SETTINGS_APP_ID, title: '设置', icon: 'settings' }],
      resolveWindow: () => ({ title: 'Example', component: content }),
    },
  });
  const windows = useWindowsStore();
  try {
    await nextTick();
    const rect = { x: 150, y: 500, width: 1000, height: 680 };
    wrapper.vm.openWindow(
      'example',
      'Example',
      { aboveDock: true, initialRect: () => rect },
      undefined,
      { modal: false },
    );
    await nextTick();
    const hidden = () => wrapper.get('[data-dock-tray]').classes().includes('is-hidden');
    expect(hidden()).toBe(false);
    windows.setRect('example', rect);
    await nextTick();
    expect(windows.get('example')?.rect).toEqual(rect);
    await wrapper.setProps({ suspended: true });
    await wrapper.setProps({ suspended: false });
    expect(hidden()).toBe(true);
    for (const [x, expected] of [
      [-1500, -800],
      [1500, 1100],
    ] as const) {
      windows.setRect('example', { ...rect, x });
      await nextTick();
      expect(windows.get('example')?.rect).toEqual({ ...rect, x: expected });
      expect(hidden()).toBe(false);
      windows.setRect('example', rect);
      await nextTick();
      expect(hidden()).toBe(true);
    }
    windows.setRect('example', { ...rect, y: 1200 });
    expect(windows.get('example')?.rect.y).toBe(744);
    windows.setRect('example', { ...rect, x: 48, width: 420 });
    await nextTick();
    expect(hidden()).toBe(false);
    windows.setRect('example', { ...rect, y: -100 });
    expect(windows.get('example')?.rect.y).toBe(28);
    windows.setRect('example', rect);
    await nextTick();
    windows.minimize('example');
    await nextTick();
    expect(hidden()).toBe(false);
  } finally {
    wrapper.unmount();
  }
});

it('maximizes flush fullscreen to the viewport and auto-hides the Dock until restored', async () => {
  const id = 'fullscreen-example';
  const preferences = { ...DOCK_DEFAULTS, dockMinimizeEffect: 'off' as const };
  const wrapper = mount(WindowHost, {
    attachTo: document.body,
    global: { plugins: [createPinia()] },
    props: {
      t: defaultT,
      dockPreferences: preferences,
      dockPins: [{ key: SETTINGS_APP_ID, title: '设置', icon: 'settings' }],
      resolveWindow: () => ({ title: 'Example', component: content }),
    },
  });
  try {
    wrapper.vm.openWindow(
      id,
      'Example',
      { ...placement, maximizable: true, maximizeToFullscreen: true },
      undefined,
      { modal: false },
    );
    await nextTick();
    const frame = wrapper.get(`[data-window-id="${id}"]`);
    const slot = frame.get('textarea').element.parentElement!;
    const toggle = frame.get('[data-window-fullscreen]');
    const tray = () => wrapper.get('[data-dock-tray]');
    expect(slot.style.paddingBottom).toBe('');
    expect(tray().classes()).not.toContain('is-hidden');
    expect(wrapper.find('.dock-reveal').exists()).toBe(false);
    await toggle.trigger('click');
    expect((frame.element as HTMLElement).style.height).toBe('100vh');
    expect(slot.style.paddingBottom).toBe('var(--desktop-safe-bottom, 0px)');
    expect(slot.style.paddingBottom).not.toContain(`${dockMetrics(preferences.dockSize).inset}px`);
    expect(tray().classes()).toContain('is-hidden');
    expect(wrapper.find('.dock-reveal').exists()).toBe(true);
    await toggle.trigger('click');
    expect(slot.style.paddingBottom).toBe('');
    expect(tray().classes()).not.toContain('is-hidden');
    expect(wrapper.find('.dock-reveal').exists()).toBe(false);

    await wrapper.setProps({ dockPreferences: { ...preferences, dockAutoHide: true } });
    expect(tray().classes()).toContain('is-hidden');
    await toggle.trigger('click');
    expect(slot.style.paddingBottom).toBe('var(--desktop-safe-bottom, 0px)');
    expect(tray().classes()).toContain('is-hidden');
    await toggle.trigger('click');
    expect(slot.style.paddingBottom).toBe('');
    expect(tray().classes()).toContain('is-hidden');
    expect(wrapper.find('.dock-reveal').exists()).toBe(true);
  } finally {
    wrapper.unmount();
  }
});
