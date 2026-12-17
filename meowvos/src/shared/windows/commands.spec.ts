import { computed, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import {
  createWindowCommandRegistry,
  isWindowCommandMenuTarget,
  windowCommandButton,
  type WindowCommand,
} from './commands';

const make = (invoke: WindowCommand['invoke'], enabled = true): WindowCommand => ({
  id: 'view.toggle-sidebar',
  section: 'view',
  label: '显示侧边栏',
  enabled,
  invoke,
});

it('routes same command IDs by window and executes a snapshot synchronously at most once', () => {
  const active = ref('a');
  const epoch = ref(0);
  const a = vi.fn(),
    b = vi.fn();
  const registry = createWindowCommandRegistry(
    (id) => id === active.value,
    () => epoch.value,
  );
  registry.register('a', { entries: () => [make(a)], context: () => 'doc-a' });
  registry.register('b', { entries: () => [make(b)], context: () => 'doc-b' });
  expect(registry.open('b')).toBeUndefined();
  const stale = registry.open('a')!;
  active.value = 'b';
  epoch.value++;
  expect(stale.run('view.toggle-sidebar', 'menu')).toBe(false);
  active.value = 'a';
  epoch.value++;
  expect(stale.run('view.toggle-sidebar', 'menu')).toBe(false);
  const fresh = registry.open('a')!;
  expect(fresh.run('view.toggle-sidebar', 'menu')).toBe(true);
  expect(a).toHaveBeenCalledExactlyOnceWith('menu');
  expect(fresh.run('view.toggle-sidebar', 'title')).toBe(false);
  expect(b).not.toHaveBeenCalled();
});

it('rejects a changed subject, disabled/duplicate/unmounted handlers; exposes only a live title', () => {
  const doc = ref(1),
    allowed = ref(true);
  const run = vi.fn();
  const registry = createWindowCommandRegistry(
    () => true,
    () => 0,
  );
  const unregister = registry.register('frame', {
    entries: () => [make(run, allowed.value)],
    context: () => doc.value,
    title: () => '文档 ' + doc.value,
  });
  const title = computed(() => registry.title('frame'));
  expect(title.value).toBe('文档 1');
  const stale = registry.open('frame')!;
  doc.value = 2;
  expect(title.value).toBe('文档 2');
  expect(stale.current()).toBe(false);
  expect(stale.entries()).toHaveLength(0);
  expect(stale.run('view.toggle-sidebar', 'menu')).toBe(false);
  const fresh = registry.open('frame')!;
  allowed.value = false;
  expect(fresh.entries()[0]?.enabled).toBe(false);
  expect(fresh.run('view.toggle-sidebar', 'title')).toBe(false);
  allowed.value = true;
  const duplicate = registry.register('frame', {
    entries: () => [make(vi.fn())],
    context: () => 2,
  });
  expect(registry.entries('frame')).toHaveLength(0);
  expect(fresh.run('view.toggle-sidebar', 'title')).toBe(false);
  duplicate();
  unregister();
  expect(title.value).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

it('does not move title or top menu focus into a different window', () => {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = [
    '<div data-window-frame data-window-id="a"><span id="a"></span><button data-window-command="view.toggle-sidebar"></button></div>',
    '<div data-window-frame data-window-id="b"><span id="b"></span><button data-window-command="view.toggle-sidebar"></button></div>',
    '<button data-window-command-menu-trigger="a"><span id="trigger"></span></button>',
    '<div data-window-command-menu="a"><button id="command"></button></div>',
  ].join('');
  const a = wrapper.querySelector('#a');
  const b = wrapper.querySelector('#b');
  const trigger = wrapper.querySelector('#trigger');
  const item = wrapper.querySelector('#command');
  expect(windowCommandButton(a, 'view.toggle-sidebar')).not.toBe(
    windowCommandButton(b, 'view.toggle-sidebar'),
  );
  expect(isWindowCommandMenuTarget(trigger, a)).toBe(true);
  expect(isWindowCommandMenuTarget(item, a)).toBe(true);
  expect(isWindowCommandMenuTarget(item, b)).toBe(false);
  expect(isWindowCommandMenuTarget(trigger, null)).toBe(false);
});
