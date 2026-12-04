import { readFileSync } from 'node:fs';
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

// 焦点反馈统一用背景/缩放，避免按空格后出现描边或外环。
it('keeps focus indicators fill-based without outlines, rings or borders', () => {
  const offenders: string[] = [];
  const focusRule = /:focus(?:-visible)?[^{}]*\{([^{}]*)\}/g;
  const focusBorderUtility = /\b(?:focus|focus-visible):(?:outline(?!-none\b)|ring|border-\[)/g;

  for (const [path, source] of Object.entries(sources)) {
    const cssBlocks = path.endsWith('.css')
      ? [source]
      : [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]!);
    for (const css of cssBlocks) {
      for (const [, block] of css.matchAll(focusRule)) {
        for (const declaration of block!.split(';')) {
          const [property, ...parts] = declaration.split(':');
          const value = parts.join(':').trim();
          const name = property!.trim();
          if (name === 'outline' && !/^(?:none|inherit|initial|unset)\b/i.test(value)) {
            offenders.push(`${path} focus outline: ${value}`);
          }
          if (
            name === 'box-shadow' &&
            !/^(?:none|inset|inherit|initial|unset)\b/i.test(value)
          ) {
            offenders.push(`${path} focus ring: ${value}`);
          }
          if (
            /^border(?:-[\w-]+)?-color$/.test(name) &&
            !/^(?:transparent|inherit|initial|unset)\b/i.test(value)
          ) {
            offenders.push(`${path} focus border: ${value}`);
          }
        }
      }
    }
    for (const [utility] of source.matchAll(focusBorderUtility)) {
      offenders.push(`${path} ${utility}`);
    }
  }

  const baseStyle = readFileSync('src/shared/styles/base.css', 'utf8');
  expect(baseStyle).toMatch(/:focus-visible\s*\{[^}]*outline:\s*none\s*!important/);
  expect(offenders).toEqual([]);
});
