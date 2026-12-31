import { defaultT } from '@/i18n';
import { parse, stringify, isLosslessNumber } from 'lossless-json';
import { load as loadYaml, YAMLException } from 'js-yaml';

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

/**
 * 去除 JSONC 注释；未闭合块注释明确抛错。可选清理尾逗号。
 * 始终保留原字符串长度与换行位置（注释字符替换为空格、尾逗号替换为空格），
 * 使解析器返回的 position 能直接映射回原文偏移。
 */
export function uncomment(text: string, stripTrailingCommas = true) {
  let result = '',
    quoted = false,
    comma = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (!quoted && c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') {
        result += ' ';
        i++;
      }
      i--;
    } else if (!quoted && c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) {
        const line = text.slice(0, i).split('\n').length;
        throw new Error(
          defaultT('tools.lineColumnUnclosedBlockComment', {
            line,
            column: text.slice(text.lastIndexOf('\n', i - 1) + 1, i).length + 1,
          }),
        );
      }
      for (let j = i; j <= end + 1; j++) {
        const ch = text[j]!;
        result += ch === '\n' || ch === '\r' ? ch : ' ';
      }
      i = end + 1;
    } else {
      if (stripTrailingCommas && !quoted && !/\s/.test(c)) {
        if (comma >= 0 && (c === '}' || c === ']'))
          result = result.slice(0, comma) + ' ' + result.slice(comma + 1);
        comma = c === ',' ? result.length : -1;
      }
      result += c;
      if (c === '"') quoted = !quoted;
      else if (quoted && c === '\\') {
        result += text[i + 1] ?? ' ';
        i++;
      }
    }
  }
  return result;
}

function skipWs(source: string, index: number) {
  while (index < source.length && /\s/.test(source[index]!)) index++;
  return index;
}

function quotedSegment(source: string, start: number) {
  const quote = source[start]!;
  let index = start + 1,
    value = '';
  while (index < source.length) {
    const ch = source[index]!;
    if (ch === quote) return { value, next: index + 1 };
    if (ch !== '\\') {
      value += ch;
      index++;
      continue;
    }
    const escaped = source[++index];
    if (escaped === undefined) break;
    if (escaped === 'u') {
      const hex = source.slice(index + 1, index + 5);
      if (!/^[\da-f]{4}$/i.test(hex)) throw new Error(defaultT('tools.invalidUnicodeEscapeInPath'));
      value += String.fromCharCode(parseInt(hex, 16));
      index += 5;
      continue;
    }
    value +=
      ({ b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' } as Record<string, string>)[
        escaped
      ] ?? escaped;
    index++;
  }
  throw new Error(defaultT('tools.unclosedStringInPath'));
}

function bracketSegment(source: string, start: number) {
  let index = skipWs(source, start + 1);
  if (source[index] === '"' || source[index] === "'") {
    const parsed = quotedSegment(source, index);
    index = skipWs(source, parsed.next);
    if (source[index] !== ']') throw new Error(defaultT('tools.missingClosingBracketInPath'));
    return { value: parsed.value, next: index + 1 };
  }
  const numberStart = index;
  while (index < source.length && /\d/.test(source[index]!)) index++;
  if (numberStart === index) throw new Error(defaultT('tools.arrayIndexMustBeANonnegative'));
  const raw = source.slice(numberStart, index);
  index = skipWs(source, index);
  if (source[index] !== ']') throw new Error(defaultT('tools.missingClosingBracketInPath'));
  return { value: raw, next: index + 1 };
}

/** 支持 $.items[0]["a.b"]、this.a.b、.a[0]、a.b[0] 与 $.a.1 的安全解析器（非 eval）。 */
export function parseJsonPath(expression: string): string[] {
  let source = expression.trim();
  if (source.startsWith('this') && (source.length === 4 || /[.[\s]/.test(source[4]!))) {
    source = source.slice(4);
  } else if (source.startsWith('$')) {
    source = source.slice(1);
  }
  if (!source) return [];
  const segments: string[] = [];
  let index = 0;
  while (index < source.length) {
    index = skipWs(source, index);
    if (index >= source.length) break;
    const ch = source[index]!;
    if (ch === '.') {
      index = skipWs(source, index + 1);
      const start = index;
      while (index < source.length && /[\w$]/.test(source[index]!)) index++;
      if (start === index) throw new Error(defaultT('tools.expectedAPropertyNameAfterThe'));
      segments.push(source.slice(start, index));
      continue;
    }
    if (ch === '[') {
      const parsed = bracketSegment(source, index);
      segments.push(parsed.value);
      index = parsed.next;
      continue;
    }
    if (/^[\w$]/.test(ch)) {
      const start = index;
      while (index < source.length && /[\w$]/.test(source[index]!)) index++;
      segments.push(source.slice(start, index));
      continue;
    }
    throw new Error(defaultT('tools.pathsSupportOnlyPropertyNamesDots'));
  }
  for (const segment of segments) {
    if (UNSAFE_KEYS.has(segment))
      throw new Error(defaultT('tools.accessToSpecialPropertyIsUnsupported', { segment }));
  }
  return segments;
}

export function getPathValue(
  root: unknown,
  segments: string[],
): { found: boolean; value: unknown } {
  let current = root;
  for (const segment of segments) {
    if (current === null || typeof current !== 'object' || isLosslessNumber(current)) {
      return { found: false, value: undefined };
    }
    const key = Array.isArray(current) && /^\d+$/.test(segment) ? String(Number(segment)) : segment;
    if (!Object.prototype.hasOwnProperty.call(current, key)) {
      return { found: false, value: undefined };
    }
    current = (current as Record<string, unknown>)[key];
  }
  return { found: true, value: current };
}

/** 仅去除 JSONC 注释、保留换行与原排版（不清理尾逗号），供底部「去除注释」按钮使用。 */
export function stripComments(text: string): string {
  let result = '',
    inString = false,
    escaped = false,
    lineComment = false,
    blockComment = false,
    blockStartLine = 1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1];
    if (lineComment) {
      if (ch === '\n' || ch === '\r') {
        lineComment = false;
        result += ch;
      }
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') {
        blockComment = false;
        i++;
      } else if (ch === '\n') {
        result += '\n';
      }
      continue;
    }
    if (inString) {
      result += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      result += ch;
    } else if (ch === '/' && next === '/') {
      lineComment = true;
      i++;
    } else if (ch === '/' && next === '*') {
      blockComment = true;
      blockStartLine = text.slice(0, i).split('\n').length;
      i++;
    } else {
      result += ch;
    }
  }
  if (blockComment) throw new Error(defaultT('tools.lineUnclosedBlockComment', { blockStartLine }));
  return result;
}

/** 底部 this 路径过滤：命中返回格式化 JSON，未命中/异常返回注释形式说明（与旧版一致）。 */
export function filterJsonText(text: string, expression: string): string {
  const trimmed = expression.trim();
  if (!trimmed) return '';
  try {
    const value = parse(uncomment(text));
    const result = getPathValue(value, parseJsonPath(trimmed));
    if (!result.found || result.value === undefined) return '// undefined';
    return stringify(result.value, null, 2) ?? `// ${String(result.value)}`;
  } catch (error) {
    const reason =
      text.trim() && !analyzeJson(text, false).ok
        ? defaultT('tools.fixJsonFirst', { reason: analyzeJson(text, false).reason })
        : error instanceof Error
          ? error.message
          : defaultT('tools.invalidFilterExpression');
    return `// ${reason}`;
  }
}

export function evaluatePath(text: string, path: string) {
  const value = parse(uncomment(text));
  const result = getPathValue(value, parseJsonPath(path));
  return {
    ...result,
    text:
      result.found && result.value !== undefined
        ? (stringify(result.value, null, 2) ?? '')
        : 'undefined',
  };
}

function order(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(order);
  if (value && typeof value === 'object' && !isLosslessNumber(value))
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, order(v)]),
    );
  return value;
}

export function format(
  text: string,
  compact = false,
  path = '',
  sort = false,
  indent: number | string = 2,
  strict = false,
) {
  const value = path
    ? (() => {
        const result = getPathValue(parse(uncomment(text)), parseJsonPath(path));
        if (!result.found) throw new Error(defaultT('tools.pathNotFound'));
        return result.value;
      })()
    : parse(strict ? text : uncomment(text));
  return stringify(sort ? order(value) : value, null, compact ? 0 : indent) ?? '';
}

/** 生成可安全嵌入字符串的压缩 JSON 转义字面量。 */
export function escapedStringify(text: string) {
  return JSON.stringify(format(text, true));
}

/** 解析字符偏移（0-based）对应的行列号（均从 1 开始）。 */
export function offsetToLineCol(text: string, offset: number) {
  const clamped = Math.max(0, Math.min(text.length, offset));
  const before = text.slice(0, clamped);
  const lines = before.split('\n');
  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 };
}

export function jsonErrorPosition(text: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/position\s+(\d+)/i);
  if (match) {
    const offset = Math.max(0, Math.min(text.length, Number(match[1])));
    return { offset, ...offsetToLineCol(text, offset) };
  }
  const lineMatch =
    message.match(/Line\s+(\d+)(?:,\s*column\s+(\d+))?:/i) ??
    message.match(/第\s*(\d+)\s*行(?:第\s*(\d+)\s*列)?/);
  if (lineMatch) {
    const lines = text.split('\n');
    const line = Math.min(lines.length, Math.max(1, Number(lineMatch[1])));
    const column = lineMatch[2] ? Number(lineMatch[2]) : 1;
    let offset = 0;
    for (let i = 0; i < line - 1; i++) offset += lines[i]!.length + 1;
    offset += Math.max(0, column - 1);
    return { offset, line, column };
  }
  return { offset: 0, line: 1, column: 1 };
}

const JSON_REASON_PATTERNS: [RegExp, string][] = [
  [/Object value expected after ':'/i, 'tools.missingValueAfterColon'],
  [/Colon ':' expected after property name/i, 'tools.missingColonAfterPropertyName'],
  [/Comma ',' expected after value/i, 'tools.missingCommaBetweenPropertiesOrArray'],
  [/Quoted object key expected but got '}'/i, 'tools.extraCommaOrMissingPropertyName'],
  [/Array item expected but got '\]'/i, 'tools.trailingCommasArenTAllowedIn'],
  [/Quoted object key expected/i, 'tools.propertyNamesRequireDoubleQuotes'],
  [/Quoted object key or end of object/i, 'tools.unclosedObjectOrMissingCommaExpected'],
  [/End of string/i, 'tools.unclosedStringMissingClosingQuote'],
  [/Expected end of input/i, 'tools.extraContentAfterRootJsonValue'],
  [/Object key expected/i, 'tools.expectedADoubleQuotedPropertyName'],
];

export function jsonErrorReason(error: unknown) {
  const message = (error instanceof Error ? error.message : String(error))
    .replace(/^Error:\s*/, '')
    .replace(/\s*at position\s+\d+.*/i, '')
    .trim();
  for (const [pattern, reason] of JSON_REASON_PATTERNS) {
    if (pattern.test(message)) return defaultT(reason);
  }
  return (
    message
      .replace(/^Line\s+\d+(?:,\s*column\s+\d+)?:\s*/i, '')
      .replace(/第\s*\d+\s*行(?:第\s*\d+\s*列)?存在/, '')
      .trim() || message
  );
}

export function describeJsonError(text: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/position\s+(\d+)/i);
  if (match) {
    const { line, column } = offsetToLineCol(text, Number(match[1]));
    return defaultT('tools.lineColumn', {
      line,
      column,
      reason: message.replace(/at position\s+\d+/i, '').trim(),
    });
  }
  return message.replace(/^Error:\s*/, '');
}

export interface JsonDiagnostic {
  ok: boolean;
  mode: 'empty' | 'json' | 'jsonc' | 'error';
  reason: string;
  detail: string;
  line: number;
  column: number;
  offset: number;
}

/** 解析并定位 JSON/JSONC；strict=true 时不允许注释和尾逗号。 */
export function analyzeJson(text: string, strict = false): JsonDiagnostic {
  if (!text.trim()) {
    return {
      ok: true,
      mode: 'empty',
      reason: defaultT('tools.waitingForInput'),
      detail: '',
      line: 1,
      column: 1,
      offset: 0,
    };
  }
  try {
    const source = strict ? text : uncomment(text);
    parse(source);
    const jsonc = !strict && source !== text;
    return {
      ok: true,
      mode: jsonc ? 'jsonc' : 'json',
      reason: jsonc ? defaultT('tools.validJsonc') : defaultT('tools.validJson'),
      detail: jsonc
        ? defaultT('tools.containsCommentsOrTrailingCommas')
        : defaultT('tools.strictJson'),
      line: 1,
      column: 1,
      offset: 0,
    };
  } catch (error) {
    const pos = jsonErrorPosition(text, error);
    return {
      ok: false,
      mode: 'error',
      reason: jsonErrorReason(error),
      detail: error instanceof Error ? error.message : String(error),
      line: pos.line,
      column: pos.column,
      offset: pos.offset,
    };
  }
}

/** XML 转 JSON：属性转 @name，混合文本转 #text，重名子节点聚合为数组。 */
export function xmlToJson(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror') || !doc.documentElement) {
    throw new Error(defaultT('tools.invalidXmlCanTConvertAutomatically'));
  }
  function convertElement(node: Element): unknown {
    const out: Record<string, unknown> = {};
    for (const attr of Array.from(node.attributes)) {
      out['@' + (attr.name.startsWith('xmlns') ? attr.name : attr.localName)] = attr.value;
    }
    const elements = Array.from(node.children);
    for (const child of elements) {
      const key = child.localName;
      const value = convertElement(child);
      if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = value;
      else if (Array.isArray(out[key])) (out[key] as unknown[]).push(value);
      else out[key] = [out[key], value];
    }
    const text = Array.from(node.childNodes)
      .filter((n) => n.nodeType === 3 || n.nodeType === 4)
      .map((n) => n.textContent ?? '')
      .join('')
      .trim();
    if (text) {
      if (!elements.length && !Object.keys(out).length) return text;
      out['#text'] = text;
    }
    return out;
  }
  return { [doc.documentElement.localName]: convertElement(doc.documentElement) };
}

/** YAML 转 JSON：使用 js-yaml CORE_SCHEMA（安全标签集），限制别名/合并键防止解析炸弹。 */
export function yamlToJson(text: string): string {
  if (!text.trim()) throw new Error(defaultT('tools.emptyYaml'));
  try {
    const value = loadYaml(text, { maxAliases: 200, maxTotalMergeKeys: 10000 });
    if (value === undefined) throw new Error(defaultT('tools.yamlDocumentHasNoContent'));
    return JSON.stringify(normalizeYamlValue(value), null, 2) ?? 'null';
  } catch (error) {
    if (error instanceof YAMLException) {
      const line = (error.mark?.line ?? 0) + 1,
        column = (error.mark?.column ?? 0) + 1;
      throw new Error(
        defaultT('tools.yamlSyntaxErrorAtLineColumn', { line, column, reason: error.reason }),
      );
    }
    if (error instanceof Error && error.message.startsWith('YAML')) throw error;
    throw new Error(error instanceof Error ? error.message : defaultT('tools.yamlParsingFailed'));
  }
}

function normalizeYamlValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeYamlValue);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object') {
    // Object.fromEntries 用自有数据属性写入，键名为 __proto__ 也不会触发原型污染
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, normalizeYamlValue(v)]),
    );
  }
  if (typeof value === 'bigint') return value.toString();
  return value;
}

/** 粘贴启发式：多行且含 YAML 键值行或列表项，且非 JSON/XML 起始。 */
export function looksLikeYaml(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('<'))
    return false;
  if (trimmed.startsWith('---')) return true;
  if (!trimmed.includes('\n')) return false;
  return /^\s*-\s+\S/m.test(text) || /^\s*[^\s:{}\[\]]+\s*:\s*(\S|$)/m.test(text);
}
