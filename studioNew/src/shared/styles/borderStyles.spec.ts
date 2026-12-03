import { expect, it } from 'vitest';

const sources = import.meta.glob<string>(
  ['/src/**/*.{css,scss,sass,less,vue,ts,tsx,js,jsx,html}', '/index.html', '!/src/**/*.spec.ts'],
  { eager: true, query: '?raw', import: 'default' },
);
const white =
  /\bwhite\b|#(?:fff[\da-f]?|ffffff(?:[\da-f]{2})?)\b|rgba?\(\s*255[\s,_]+255[\s,_]+255\b/i;
const borderProperty =
  /^(?:border(?:-(?!radius)[\w-]+)?|outline(?:-[\w-]+)?|box-shadow|--[\w-]*(?:border|outline|ring|shadow)[\w-]*)$/;

it('keeps white borders, outlines and shadow rings out of styles and inline declarations', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(0);
  const offenders: string[] = [];
  for (const [path, source] of Object.entries(sources)) {
    const cssBlocks = path.endsWith('.css')
      ? [source]
      : [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]!);
    const inlineStyles = [...source.matchAll(/(?<!:)style="([^"]*)"/g)].map((match) => match[1]!);
    for (const css of [...cssBlocks, ...inlineStyles]) {
      for (const [, property, value] of css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?:;|$)/g)) {
        if (borderProperty.test(property!) && white.test(value!)) {
          offenders.push(`${path} ${property} ${value}`);
        }
      }
    }
    for (const [, property, , value] of source.matchAll(
      /\b(border(?:[A-Z]\w*)?|outline(?:[A-Z]\w*)?|boxShadow|lineColor)\s*:\s*(['"`])([^'"`]+)\2/g,
    )) {
      if (white.test(value!)) offenders.push(`${path} ${property} ${value}`);
    }
    for (const [utility] of source.matchAll(
      /\b(?:border(?:-[trblxyse])?|outline|ring(?:-offset)?|divide|shadow)-(?:white(?:\/[\d.]+)?|\[[^\]]+\])/g,
    )) {
      if (white.test(utility)) offenders.push(`${path} ${utility}`);
    }
  }
  expect(offenders).toEqual([]);
});
