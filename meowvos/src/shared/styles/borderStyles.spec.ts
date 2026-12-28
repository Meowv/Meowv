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
/** 玻璃拟态的柔和边缘允许到这个不透明度；更高的白色描边会形成可见白线。 */
const softEdgeAlpha = 0.15;

/** 提取值里每个纯白颜色的不透明度。 */
function whiteAlphas(value: string): number[] {
  const alphas: number[] = [];
  for (const match of value.matchAll(
    /rgba?\(\s*255[\s,_]+255[\s,_]+255(?:\s*[/,]\s*([\d.]+)(%?))?\s*\)/gi,
  )) {
    if (match[1] === undefined) alphas.push(1);
    else alphas.push(match[2] === '%' ? Number(match[1]) / 100 : Number(match[1]));
  }
  for (const match of value.matchAll(/#([\da-f]{3,8})\b/gi)) {
    const hex = match[1]!;
    const rgb = hex.length <= 4 ? hex.slice(0, 3) : hex.slice(0, 6);
    const expanded = rgb.length === 3 ? [...rgb].map((part) => part + part).join('') : rgb;
    if (expanded.toLowerCase() !== 'ffffff') continue;
    alphas.push(
      hex.length === 4
        ? parseInt(hex[3]! + hex[3]!, 16) / 255
        : hex.length === 8
          ? parseInt(hex.slice(6), 16) / 255
          : 1,
    );
  }
  return alphas;
}

/** 按括号深度切分逗号，避免把 rgb() 内部的逗号当成层级分隔。 */
function splitLayers(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (char === ',' && depth === 0) {
      layers.push(value.slice(start, index));
      start = index + 1;
    }
  }
  layers.push(value.slice(start));
  return layers;
}

/**
 * 违规判定：inset 高光属于玻璃本体，永远允许；
 * 非 inset 的白色外环与超过软边阈值的白色描边才算违规。
 */
function violatesWhiteRule(property: string, value: string): boolean {
  if (property.toLowerCase() === 'box-shadow' || property === 'boxShadow') {
    return splitLayers(value).some(
      (layer) =>
        !/^\s*inset\b/i.test(layer) && whiteAlphas(layer).some((alpha) => alpha > softEdgeAlpha),
    );
  }
  return whiteAlphas(value).some((alpha) => alpha > softEdgeAlpha);
}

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
        if (borderProperty.test(property!) && violatesWhiteRule(property!, value!)) {
          offenders.push(`${path} ${property} ${value}`);
        }
      }
    }
    for (const [, property, , value] of source.matchAll(
      /\b(border(?:[A-Z]\w*)?|outline(?:[A-Z]\w*)?|boxShadow|lineColor)\s*:\s*(['"`])([^'"`]+)\2/g,
    )) {
      if (violatesWhiteRule(property!, value!)) offenders.push(`${path} ${property} ${value}`);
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
  const focusBorderUtility =
    /\b(?:focus|focus-visible|focus-within):(?:outline(?!-none\b)|ring|border-\[)/g;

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
          if (name === 'box-shadow' && !/^(?:none|inherit|initial|unset)\b/i.test(value)) {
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
