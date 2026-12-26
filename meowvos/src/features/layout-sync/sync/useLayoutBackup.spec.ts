import { afterEach, expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import { clearToasts, toastItems } from '@/shared/composables/useToast';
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

it('confirms the backup in settings and applies it with the 替换整个桌面 action', async () => {
  const replaceLayout = vi.fn();
  const { review, onImportFile } = useLayoutBackup(
    { layout: { pages: [] }, replaceLayout, rollback: vi.fn() },
    defaultT,
  );
  await onImportFile(fileEvent(JSON.stringify({ layout: legacyLayout })));
  expect(review.value?.message).toBe(
    defaultT('import.summary.total', { count: 1, pages: 1, current: 0, currentPages: 0 }),
  );
  expect(replaceLayout).not.toHaveBeenCalled();
  review.value!.apply();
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
  const { review, cancelImport, onImportFile } = useLayoutBackup(
    { layout: { pages: [] }, replaceLayout, rollback: vi.fn() },
    defaultT,
  );
  await onImportFile(fileEvent(JSON.stringify({ layout: legacyLayout })));
  const stale = review.value!;
  cancelImport();
  stale.apply();
  expect(replaceLayout).not.toHaveBeenCalled();
});

it('reports an invalid backup in the error toast without asking to apply', async () => {
  const replaceLayout = vi.fn();
  const { review, onImportFile } = useLayoutBackup(
    { layout: { pages: [] }, replaceLayout, rollback: vi.fn() },
    defaultT,
  );
  await onImportFile(
    fileEvent(JSON.stringify({ layout: { pages: [[{ id: 'bad', type: 'link' }]] } })),
  );

  expect(review.value).toBeUndefined();
  expect(toastItems.value.find((item) => item.key === 'import-error')).toMatchObject({
    kind: 'error',
    message: defaultT('import.issueAtPath', {
      path: 'layout.pages[0][0].title',
      reason: defaultT('import.currentFormat'),
    }),
  });
});

it('rejects a confirmation after edits and never rolls back later changes', async () => {
  const desktop = {
    layout: { pages: [[]] as never[][] },
    replaceLayout: vi.fn(),
    rollback: vi.fn(() => true),
  };
  const { review, onImportFile } = useLayoutBackup(desktop, defaultT);
  const open = () => onImportFile(fileEvent(JSON.stringify({ layout: legacyLayout })));
  await open();
  desktop.layout.pages.push([]);
  review.value!.apply();
  expect(desktop.replaceLayout).not.toHaveBeenCalled();
  await open();
  review.value!.apply();
  expect(desktop.replaceLayout).toHaveBeenCalledOnce();
  desktop.layout = { pages: [[]] };
  toastItems.value.find((item) => item.key === 'import-undo')!.action!.run();
  expect(desktop.rollback).not.toHaveBeenCalled();
});
