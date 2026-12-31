import { expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  SUPPORTED_LOCALES,
  dictionaries,
  isLocale,
  translate,
} from '@/i18n';

it('defaults to Chinese and derives the locale list from the dictionary registry', () => {
  expect(DEFAULT_LOCALE).toBe('zh');
  expect(SUPPORTED_LOCALES).toEqual(['zh', 'en']);
  expect(isLocale('zh')).toBe(true);
  expect(isLocale('en')).toBe(true);
  expect(isLocale('fr')).toBe(false);
  expect(isLocale(undefined)).toBe(false);
});

it('keeps every supported dictionary complete, self-labelled and interpolable', () => {
  const reference = dictionaries[DEFAULT_LOCALE];
  const parameters = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

  expect(Object.keys(reference).sort()).toContain('common.language.zh');
  for (const locale of SUPPORTED_LOCALES) {
    expect(LOCALE_META[locale].htmlLang).toBeTruthy();
    expect(Object.keys(dictionaries[locale]).sort()).toEqual(Object.keys(reference).sort());
    expect(dictionaries[locale][`common.language.${locale}`]).toBeTruthy();
    for (const [key, value] of Object.entries(reference)) {
      expect(dictionaries[locale][key]?.trim(), key).toBeTruthy();
      if (locale === 'en') expect(dictionaries[locale][key], key).not.toMatch(/\p{Script=Han}/u);
      expect(parameters(dictionaries[locale][key]!), key).toEqual(parameters(value));
    }
  }
});

it('translates with the default dictionary and falls back visibly for missing keys', () => {
  expect(translate(DEFAULT_LOCALE, 'common.language.zh')).toBe('中文');
  expect(translate(DEFAULT_LOCALE, 'missing.key')).toBe('missing.key');
});

it('resolves application names and preview controls in Chinese', () => {
  for (const key of ['camera.title', 'preview.title', 'preview.render', 'preview.fileInfo'])
    expect(translate('zh', key), key).toMatch(/[\p{Script=Han}]/u);
});
