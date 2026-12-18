import { chat } from './chat';
import { documents } from './documents';
import { books } from './books';
import { camera } from './camera';
import { markdown } from './markdown';
import { mermaid } from './mermaid';
import { mind } from './mind';
import { whiteboard } from './whiteboard';
import { files } from './files';
import { common } from './common';
import { about } from './about';
import { desktop } from './desktop';
import { widgets } from './widgets';
import { account } from './account';
import { explore } from './explore';
import { preferences } from './preferences';
import { wallpaper } from './wallpaper';
import { menuBar } from './menuBar';
import { controlCenter } from './controlCenter';
import { notes } from './notes';
import { layoutSync } from './layoutSync';
import { media } from './media';
import { radio } from './radio';
import { music } from './music';
import { preview } from './preview';

export type Translate = (key: string, params?: Record<string, string | number>) => string;

type MessageMap = Record<string, string>;

const zh: MessageMap = {
  ...common,
  ...files,
  ...documents,
  ...chat,
  ...books,
  ...camera,
  ...markdown,
  ...mermaid,
  ...mind,
  ...whiteboard,
  ...about,
  ...desktop,
  ...widgets,
  ...account,
  ...explore,
  ...preferences,
  ...layoutSync,
  ...media,
  ...radio,
  ...music,
  ...preview,
  ...notes,
  ...menuBar,
  ...controlCenter,
  ...wallpaper,
};

/** 语言目录：新增语言时在此添加词典与 `LOCALE_META` 项。 */
export const dictionaries = { zh } satisfies Record<string, MessageMap>;

export type Locale = keyof typeof dictionaries;
export const DEFAULT_LOCALE: Locale = 'zh';
export const SUPPORTED_LOCALES: readonly Locale[] = Object.keys(dictionaries) as Locale[];
export const LOCALE_META: Record<Locale, { htmlLang: string }> = {
  zh: { htmlLang: 'zh-CN' },
};

/** 过滤存储与远端偏好中过期或不支持的语言值。 */
export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(dictionaries, value);
}

/** 替换 `{name}` 占位符；未知占位符原样保留，便于诊断。 */
function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

/** 翻译点分键；缺少文案时回退为键名，使界面上能立刻看出来。 */
export function translate(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
): string {
  const template = dictionaries[locale]?.[key] ?? dictionaries[DEFAULT_LOCALE][key] ?? key;
  return interpolate(template, params);
}

export function defaultT(key: string, params?: Record<string, string | number>): string {
  return translate(DEFAULT_LOCALE, key, params);
}

export function intlLocale(language: string): string {
  return isLocale(language)
    ? LOCALE_META[language].htmlLang
    : language || LOCALE_META[DEFAULT_LOCALE].htmlLang;
}
