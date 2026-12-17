import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { defaultT } from '@/i18n';
import { createWindowCommandRegistry } from '@/shared/windows/commands';
import AppCommandMenus from './AppCommandMenus.vue';

let mounted: VueWrapper | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function setup(width = 500) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  const id = ref('editor');
  const context = ref('document-a');
  const hidden = ref(false);
  const run = vi.fn(() => void (hidden.value = !hidden.value));
  const other = vi.fn();
  const registry = createWindowCommandRegistry(
    (candidate) => id.value === candidate,
    () => 0,
  );
  registry.register('editor', {
    context: () => context.value,
    entries: () => [
      { id: 'side', section: 'view', label: '文件区', checked: !hidden.value, invoke: run },
      {
        id: 'canvas',
        section: 'view',
        label: '画布',
        checked: true,
        radio: true,
        invoke: vi.fn(),
      },
      { id: 'save', section: 'file', label: '写回', enabled: false, invoke: other },
    ],
  });
  const target = {
    id: 'editor',
    entries: () => registry.entries('editor'),
    open: () => registry.open('editor'),
  };
  const view = mount(AppCommandMenus, {
    attachTo: document.body,
    props: { name: '编辑器', t: defaultT, target },
  });
  mounted = view;
  return { view, id, context, run, other };
}

it('offers compact and normal command presentation with correct check and disabled semantics', async () => {
  const { view, run, other } = setup(115);
  const trigger = view.get('button[data-window-command-menu-trigger]');
  expect(trigger.attributes('aria-label')).toContain('编辑器');
  const repeated = new KeyboardEvent('keydown', {
    key: 'Enter',
    repeat: true,
    bubbles: true,
    cancelable: true,
  });
  expect(trigger.element.dispatchEvent(repeated)).toBe(false);
  expect(view.find('[role="menu"]').exists()).toBe(false);
  await trigger.trigger('click');
  expect(view.get('[role="menuitemcheckbox"]').attributes('aria-checked')).toBe('true');
  expect(view.get('[role="menuitemradio"]').attributes('aria-checked')).toBe('true');
  expect(view.get('[role="menuitem"]').attributes('disabled')).toBeDefined();
  await view.get('[role="menuitemcheckbox"]').trigger('click');
  expect(run).toHaveBeenCalledExactlyOnceWith('menu');
  expect(other).not.toHaveBeenCalled();
  expect(view.find('[role="menu"]').exists()).toBe(false);
  expect(document.activeElement).toBe(trigger.element);
});

it('closes when the current object/foreground changes without touching the stale action', async () => {
  const { view, id, context, run } = setup();
  await view.vm.$nextTick();
  const trigger = view.get('[data-window-command-section="view"]');
  await trigger.trigger('click');
  expect(view.find('[role="menu"]').exists()).toBe(true);
  context.value = 'document-b';
  await view.vm.$nextTick();
  expect(view.find('[role="menu"]').exists()).toBe(false);
  expect(run).not.toHaveBeenCalled();
  await trigger.trigger('click');
  expect(view.find('[role="menu"]').exists()).toBe(true);
  id.value = 'other-window';
  await view.vm.$nextTick();
  expect(view.find('[role="menu"]').exists()).toBe(false);
  expect(run).not.toHaveBeenCalled();
});
