import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { APP_REGISTRY } from '@/domain/systemApps';
import { defaultT } from '@/i18n';
import {
  createWindowCommandRegistry,
  WINDOW_COMMAND_BIND,
  type WindowCommandProvider,
} from '@/shared/windows/commands';
import AppsApp from './AppsApp.vue';

it('focuses the same compact search field and launches only the selected match', async () => {
  const commands = createWindowCommandRegistry(
    () => true,
    () => 0,
  );
  const launch = vi.fn();
  const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
  const app = mount(AppsApp, {
    attachTo: document.body,
    props: {
      t: defaultT,
      launch,
      closeLauncher: vi.fn(),
      host: {
        apps: () => APP_REGISTRY.filter((entry) => entry.showInLauncher),
        interactive: () => true,
        order: () => [],
        saveOrder: vi.fn(),
        hasShortcut: () => false,
        toggleShortcut: vi.fn(),
        isPinned: () => false,
        togglePin: vi.fn(),
        dragging: vi.fn(),
        drop: vi.fn(),
      },
    },
    global: {
      provide: {
        [WINDOW_COMMAND_BIND as symbol]: (provider: WindowCommandProvider) =>
          commands.register('apps', provider),
      },
    },
  });
  try {
    const search = app.get<HTMLInputElement>('input[type="search"]');
    await search.setValue('cal');
    expect(commands.entries('apps')).toMatchObject([
      { id: 'view.search-apps', placement: 'trailing' },
    ]);
    expect(commands.open('apps')?.run('view.search-apps', 'title')).toBe(true);
    expect(document.activeElement).toBe(search.element);
    expect(search.element.value).toBe('cal');
    await search.trigger('keydown', { key: 'ArrowDown' });
    await search.trigger('keydown', { key: 'ArrowRight' });
    expect(app.get('.apps-tile-selected').attributes('data-app-id')).toBe('app-calculator');
    await search.trigger('keydown', { key: 'Enter', isComposing: true });
    expect(launch).not.toHaveBeenCalled();
    await search.trigger('keydown', { key: 'Enter' });
    expect(launch).toHaveBeenCalledExactlyOnceWith('calculator');
  } finally {
    app.unmount();
    width.mockRestore();
  }
  expect(commands.entries('apps')).toHaveLength(0);
});
