import { ref } from 'vue';
import type { useDesktopStore } from '@/features/desktop';
import type { Translate } from '@/i18n';
import { confirmToast, dismissToastKey, showToast } from '@/shared/composables/useToast';
import { readLayoutBackup, stripLegacyWidgetConfigs } from './backup';

export function useLayoutBackup(
  desktop: Pick<ReturnType<typeof useDesktopStore>, 'layout' | 'replaceLayout'>,
  t: Translate,
) {
  const importInput = ref<HTMLInputElement | null>(null);
  let importRead = 0;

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
      const confirmed = await confirmToast({
        message: t('import.summary.total', {
          count: result.itemCount,
          pages: result.layout.pages.length,
        }),
        confirmLabel: t('import.apply'),
        key: 'confirm:import',
      });
      if (!confirmed || read !== importRead) return;
      desktop.replaceLayout(result.layout);
    } catch {
      if (read === importRead)
        showToast(t('import.failed'), { kind: 'error', key: 'import-error' });
    }
  }

  return { importInput, exportLayout, onImportFile };
}
