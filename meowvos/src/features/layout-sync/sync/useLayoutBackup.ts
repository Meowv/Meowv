import { getCurrentScope, onScopeDispose, ref } from 'vue';
import type { useDesktopStore } from '@/features/desktop';
import type { Translate } from '@/i18n';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { readLayoutBackup, stripLegacyWidgetConfigs } from './backup';

export function useLayoutBackup(
  desktop: Pick<ReturnType<typeof useDesktopStore>, 'layout' | 'replaceLayout' | 'rollback'>,
  t: Translate,
) {
  const importInput = ref<HTMLInputElement | null>(null);
  let importRead = 0;
  const review = ref<{ message: string; apply: () => void }>();
  function cancelImport() {
    importRead++;
    review.value = undefined;
  }
  if (getCurrentScope()) onScopeDispose(cancelImport);

  function exportLayout(): void {
    const payload = JSON.stringify(
      { layout: stripLegacyWidgetConfigs(desktop.layout), exported_at: new Date().toISOString() },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `meowv-os-layout-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function onImportFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const read = ++importRead;
    const original = desktop.layout;
    const snapshot = JSON.stringify(original);
    const existing = readLayoutBackup({ layout: original });
    review.value = undefined;
    dismissToastKey('import-error');

    try {
      const text = await file.text();
      if (read !== importRead) return;
      const parsed: unknown = JSON.parse(text);
      const result = readLayoutBackup(parsed);
      if ('errorPath' in result) {
        showToast(
          t('import.issueAtPath', { path: result.errorPath, reason: t('import.currentFormat') }),
          { kind: 'error', key: 'import-error' },
        );
        return;
      }
      review.value = {
        message: t('import.summary.total', {
          count: result.itemCount,
          pages: result.layout.pages.length,
          current: 'itemCount' in existing ? existing.itemCount : original.pages.flat().length,
          currentPages: original.pages.length,
        }),
        apply() {
          if (read !== importRead) return;
          cancelImport();
          if (desktop.layout !== original || JSON.stringify(desktop.layout) !== snapshot) {
            showToast(t('import.stale'), { kind: 'warning' });
            return;
          }
          desktop.replaceLayout(result.layout);
          const applied = desktop.layout;
          const version = JSON.stringify(applied);
          showToast(t('import.done'), {
            key: 'import-undo',
            action: {
              label: t('import.undo'),
              run() {
                if (
                  desktop.layout !== applied ||
                  JSON.stringify(desktop.layout) !== version ||
                  !desktop.rollback()
                )
                  showToast(t('import.stale'), { kind: 'warning' });
              },
            },
          });
        },
      };
    } catch {
      if (read === importRead)
        showToast(t('import.failed'), { kind: 'error', key: 'import-error' });
    }
  }

  return { review, cancelImport, importInput, exportLayout, onImportFile };
}
