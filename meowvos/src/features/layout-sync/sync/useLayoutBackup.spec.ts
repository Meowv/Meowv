import { flushPromises } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import { clearToasts, dismissToast, toastItems } from '@/shared/composables/useToast';
import { useLayoutBackup } from './useLayoutBackup';

afterEach(() => {
  clearToasts();
  vi.restoreAllMocks();
});

function fileEvent(text: string): Event {
  const input = document.createElement('input');
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [{ text: async () => text }],
  });
  return { target: input } as unknown as Event;
}

const legacyLayout = {
  pages: [
    [
      {
        id: 'weather',
        type: 'widget',
        title: 'Weather',
        widgetType: 'weather',
        widgetSize: 'xlarge',
        widgetConfig: { widgetType: 'weather', type: 'weather' },
      },
    ],
  ],
};

it('confirms the backup in a global toast and applies it with the 应用 action', async () => {
  const replaceLayout = vi.fn();
  const { onImportFile } = useLayoutBackup({ layout: { pages: [] }, replaceLayout }, defaultT);
  const pending = onImportFile(fileEvent(JSON.stringify({ layout: legacyLayout })));
  await flushPromises();

  const toast = toastItems.value.find((item) => item.key === 'confirm:import');
  expect(toast?.message).toBe(defaultT('import.summary.total', { count: 1, pages: 1 }));
  expect(toast?.action?.label).toBe('应用');
  expect(replaceLayout).not.toHaveBeenCalled();

  dismissToast(toast!.id, 'action');
  toast!.action!.run();
  await pending;

  expect(replaceLayout).toHaveBeenCalledExactlyOnceWith({
    pages: [
      [
        {
          ...legacyLayout.pages[0][0],
          widgetConfig: { widgetType: 'weather' },
        },
      ],
    ],
  });
});

it('keeps the current layout when the import confirmation is cancelled', async () => {
  const replaceLayout = vi.fn();
  const { onImportFile } = useLayoutBackup({ layout: { pages: [] }, replaceLayout }, defaultT);
  const pending = onImportFile(fileEvent(JSON.stringify({ layout: legacyLayout })));
  await flushPromises();

  const toast = toastItems.value.find((item) => item.key === 'confirm:import');
  dismissToast(toast!.id);
  await pending;
  expect(replaceLayout).not.toHaveBeenCalled();
});

it('reports an invalid backup in the error toast without asking to apply', async () => {
  const replaceLayout = vi.fn();
  const { onImportFile } = useLayoutBackup({ layout: { pages: [] }, replaceLayout }, defaultT);
  await onImportFile(
    fileEvent(JSON.stringify({ layout: { pages: [[{ id: 'bad', type: 'link' }]] } })),
  );

  expect(toastItems.value.some((item) => item.key === 'confirm:import')).toBe(false);
  expect(toastItems.value.find((item) => item.key === 'import-error')).toMatchObject({
    kind: 'error',
    message: defaultT('import.issueAtPath', {
      path: 'layout.pages[0][0].title',
      reason: defaultT('import.currentFormat'),
    }),
  });
});
