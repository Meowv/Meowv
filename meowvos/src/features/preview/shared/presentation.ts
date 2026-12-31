import { activeLocale, intlLocale, defaultT as t } from '@/i18n';
export function displayName(value: string | undefined) {
  // File.name is normally just a basename. Do not display incidental paths or bidi control characters.
  const basename = value?.split(/[\\/]/).at(-1) ?? '';
  // eslint-disable-next-line no-control-regex -- screen-facing names intentionally exclude control characters
  const nameControls = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;
  return basename.replace(nameControls, '') || t('preview.unnamed');
}

export function fileSize(bytes: number) {
  const index = bytes >= 1024 ** 3 ? 3 : bytes >= 1024 ** 2 ? 2 : bytes >= 1024 ? 1 : 0;
  return (
    (bytes / 1024 ** index).toLocaleString(intlLocale(activeLocale.value), {
      maximumFractionDigits: 1,
    }) +
    ' ' +
    ['B', 'KB', 'MB', 'GB'][index]
  );
}
