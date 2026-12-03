import { onBeforeUnmount, ref } from 'vue';
import type { useDesktopStore } from '@/features/desktop';
import type { Translate } from '@/i18n';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { readLayoutBackup } from './backup';

export function useLayoutBackup(
  desktop: Pick<ReturnType<typeof useDesktopStore>, 'layout' | 'replaceLayout' | 'resetToDefault'>,
  t: Translate,
) {
  const importInput = ref<HTMLInputElement | null>(null);
  const importPreview = ref<Extract<
    ReturnType<typeof readLayoutBackup>,
    { layout: unknown }
  > | null>(null);
  let importRead = 0;
  function exportLayout(kind: 'layout' | 'before-import' = 'layout'): void {
    const payload = JSON.stringify(
      { layout: desktop.layout, exported_at: new Date().toISOString() },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `meowv-studio-${kind}-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function onImportFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;

    const read = ++importRead;
    dismissToastKey('backup-summary');
    importPreview.value = null;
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

      importPreview.value = result;
    } catch {
      if (read === importRead)
        showToast(t('import.failed'), { kind: 'error', key: 'import-error' });
    } finally {
      // 允许重新选择同一个文件。
      if (read === importRead && importInput.value) importInput.value.value = '';
    }
  }

  function applyImport(): void {
    const preview = importPreview.value;
    if (!preview?.layout) return;

    exportLayout('before-import');
    desktop.replaceLayout(preview.layout);
    showToast(
      t('import.summary.total', { count: preview.itemCount, pages: preview.layout.pages.length }),
      { kind: 'success', key: 'backup-summary' },
    );
    importPreview.value = null;
  }

  function resetDesktop(): void {
    importRead++;
    if (importInput.value) importInput.value.value = '';
    importPreview.value = null;
    desktop.resetToDefault();
    showToast(t('settings.backup.resetDone'), { kind: 'success', key: 'backup-summary' });
    dismissToastKey('import-error');
  }
  onBeforeUnmount(() => {
    importRead++;
  });
  return { importInput, importPreview, exportLayout, onImportFile, applyImport, resetDesktop };
}
