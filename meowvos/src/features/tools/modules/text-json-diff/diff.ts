import { isLosslessNumber, parse, stringify } from 'lossless-json';
import { uncomment } from '../../shared/json';

export type DiffGranularity = 'line' | 'word' | 'character';

export interface IgnoreRules {
  case: boolean;
  whitespace: boolean;
  blankLines: boolean;
}

export interface DiffOptions {
  granularity?: DiffGranularity;
  ignore?: Partial<IgnoreRules>;
}

export interface Span {
  text: string;
  changed: boolean;
}

export interface DiffRow {
  type: 'equal' | 'add' | 'remove' | 'change';
  leftLine?: number;
  rightLine?: number;
  left?: string;
  right?: string;
  leftSpans?: Span[];
  rightSpans?: Span[];
}

export interface DiffSummary {
  added: number;
  removed: number;
  modified: number;
  totalRows: number;
}

const MAX_LCS_CELLS = 2_000_000;
const WINDOW = 96;

function resolveIgnore(ignore?: Partial<IgnoreRules>): IgnoreRules {
  return { case: false, whitespace: false, blankLines: false, ...ignore };
}

function normalize(value: string, rules: IgnoreRules) {
  let next = rules.whitespace ? value.replace(/\s+/g, ' ').trim() : value;
  if (rules.case) next = next.toLocaleLowerCase();
  return next;
}

interface LineToken {
  raw: string;
  norm: string;
  line: number;
}

function toLines(input: string, rules: IgnoreRules): LineToken[] {
  return input
    .split('\n')
    .map((raw, index) => ({ raw, norm: normalize(raw, rules), line: index + 1 }))
    .filter((token) => !(rules.blankLines && token.norm.trim() === ''));
}

type Op = { type: 'equal' | 'remove' | 'add'; a?: number; b?: number };

function windowedOps(a: LineToken[], b: LineToken[]): Op[] {
  const ops: Op[] = [];
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i]!.norm === b[j]!.norm) {
      ops.push({ type: 'equal', a: i++, b: j++ });
      continue;
    }
    const offsets = new Map<string, number>();
    for (let cursor = j; cursor < Math.min(b.length, j + WINDOW + 1); cursor++) {
      const key = b[cursor]!.norm;
      if (!offsets.has(key)) offsets.set(key, cursor - j);
    }
    let best: { ai: number; bi: number; score: number } | undefined;
    for (let cursor = i; cursor < Math.min(a.length, i + WINDOW + 1); cursor++) {
      const off = offsets.get(a[cursor]!.norm);
      if (off === undefined || (cursor === i && off === 0)) continue;
      const score = cursor - i + off;
      if (!best || score < best.score) best = { ai: cursor, bi: j + off, score };
    }
    if (best) {
      while (i < best.ai) ops.push({ type: 'remove', a: i++ });
      while (j < best.bi) ops.push({ type: 'add', b: j++ });
    } else {
      if (i < a.length && (j >= b.length || a.length - i >= b.length - j)) {
        ops.push({ type: 'remove', a: i++ });
      } else if (j < b.length) {
        ops.push({ type: 'add', b: j++ });
      }
    }
  }
  return ops;
}

function computeOps(a: LineToken[], b: LineToken[]): Op[] {
  if ((a.length + 1) * (b.length + 1) > MAX_LCS_CELLS) return windowedOps(a, b);
  const columns = b.length + 1;
  const table = new Uint32Array((a.length + 1) * columns);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const cell = i * columns + j;
      table[cell] =
        a[i]!.norm === b[j]!.norm
          ? table[(i + 1) * columns + j + 1]! + 1
          : Math.max(table[(i + 1) * columns + j]!, table[cell + 1]!);
    }
  }
  const ops: Op[] = [];
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i]!.norm === b[j]!.norm) {
      ops.push({ type: 'equal', a: i++, b: j++ });
    } else if (
      j >= b.length ||
      (i < a.length && table[(i + 1) * columns + j]! >= table[i * columns + j + 1]!)
    ) {
      ops.push({ type: 'remove', a: i++ });
    } else {
      ops.push({ type: 'add', b: j++ });
    }
  }
  return ops;
}

function pushSpan(list: Span[], text: string, changed: boolean) {
  if (!text) return;
  const last = list.at(-1);
  if (last && last.changed === changed) last.text += text;
  else list.push({ text, changed });
}

/** 计算同一行内词级或字符级的增删片段，用于加深高亮。 */
export function inlineSpans(
  left: string,
  right: string,
  granularity: DiffGranularity,
  rawRules?: Partial<IgnoreRules>,
): { leftSpans: Span[]; rightSpans: Span[] } {
  const rules = resolveIgnore(rawRules);
  if (left === right)
    return {
      leftSpans: [{ text: left, changed: false }],
      rightSpans: [{ text: right, changed: false }],
    };
  const pattern =
    granularity === 'character' ? /[\s\S]/gu : /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;
  const ta = left.match(pattern) ?? [],
    tb = right.match(pattern) ?? [];
  if ((ta.length + 1) * (tb.length + 1) > 80_000) {
    return {
      leftSpans: [{ text: left, changed: true }],
      rightSpans: [{ text: right, changed: true }],
    };
  }
  const columns = tb.length + 1;
  const table = new Uint16Array((ta.length + 1) * columns);
  for (let i = ta.length - 1; i >= 0; i--) {
    for (let j = tb.length - 1; j >= 0; j--) {
      table[i * columns + j] =
        normalize(ta[i]!, rules) === normalize(tb[j]!, rules)
          ? table[(i + 1) * columns + j + 1]! + 1
          : Math.max(table[(i + 1) * columns + j]!, table[i * columns + j + 1]!);
    }
  }
  const leftSpans: Span[] = [],
    rightSpans: Span[] = [];
  let i = 0,
    j = 0;
  while (i < ta.length || j < tb.length) {
    if (i < ta.length && j < tb.length && normalize(ta[i]!, rules) === normalize(tb[j]!, rules)) {
      pushSpan(leftSpans, ta[i]!, false);
      pushSpan(rightSpans, tb[j]!, false);
      i++;
      j++;
    } else if (
      j < tb.length &&
      (i >= ta.length || table[i * columns + j + 1]! > table[(i + 1) * columns + j]!)
    ) {
      pushSpan(rightSpans, tb[j++], true);
    } else {
      pushSpan(leftSpans, ta[i++], true);
    }
  }
  return { leftSpans, rightSpans };
}

export function compareText(leftInput: string, rightInput: string, options: DiffOptions = {}) {
  const rules = resolveIgnore(options.ignore),
    granularity = options.granularity ?? 'line';
  const a = toLines(leftInput, rules),
    b = toLines(rightInput, rules);
  const ops = computeOps(a, b);
  const rows: DiffRow[] = [];
  const changeIndexes: number[] = [];
  let i = 0;

  while (i < ops.length) {
    if (ops[i]!.type === 'equal') {
      const op = ops[i++]!;
      rows.push({
        type: 'equal',
        leftLine: a[op.a!]!.line,
        rightLine: b[op.b!]!.line,
        left: a[op.a!]!.raw,
        right: b[op.b!]!.raw,
      });
      continue;
    }
    const removed: LineToken[] = [],
      added: LineToken[] = [];
    while (i < ops.length && ops[i]!.type !== 'equal') {
      const op = ops[i++]!;
      if (op.type === 'remove') removed.push(a[op.a!]!);
      else added.push(b[op.b!]!);
    }
    const paired = Math.min(removed.length, added.length);
    if (removed.length || added.length) {
      const start = rows.length;
      for (let k = 0; k < paired; k++) {
        const l = removed[k]!.raw,
          r = added[k]!.raw;
        const spans = inlineSpans(l, r, granularity, rules);
        rows.push({
          type: 'change',
          leftLine: removed[k]!.line,
          rightLine: added[k]!.line,
          left: l,
          right: r,
          ...spans,
        });
      }
      for (let k = paired; k < removed.length; k++) {
        rows.push({ type: 'remove', leftLine: removed[k]!.line, left: removed[k]!.raw });
      }
      for (let k = paired; k < added.length; k++) {
        rows.push({ type: 'add', rightLine: added[k]!.line, right: added[k]!.raw });
      }
      // 每个连续差异块只导航一次
      if (start < rows.length) changeIndexes.push(start);
    }
  }

  const summary: DiffSummary = {
    added: rows.filter((r) => r.type === 'add').length,
    removed: rows.filter((r) => r.type === 'remove').length,
    modified: rows.filter((r) => r.type === 'change').length,
    totalRows: rows.length,
  };
  return { rows, changeIndexes, summary };
}

/** 兼容函数：返回全量对齐行（含 equal 上下文行）。 */
export function diff(left: string, right: string, options: DiffOptions = {}): DiffRow[] {
  return compareText(left, right, options).rows;
}

/* ---------- JSON 结构化差异（保留 lossless-json 大整数精度） ---------- */

export type StructuralDiffKind = 'added' | 'removed' | 'modified' | 'type-changed';
export interface StructuralDifference {
  kind: StructuralDiffKind;
  pointer: string;
  originalLine?: number;
  modifiedLine?: number;
  originalValue?: string;
  modifiedValue?: string;
}
export interface JsonPresentation {
  value: unknown;
  text: string;
  locations: Map<string, number>;
}

type KeyOrders = Map<string, string[]>;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !isLosslessNumber(v);

function pointerSegment(v: string) {
  return v.replace(/~/g, '~0').replace(/\//g, '~1');
}
function childPointer(parent: string, key: string) {
  return `${parent}/${pointerSegment(key)}`;
}
function jsonType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (isLosslessNumber(value)) return 'number';
  return typeof value;
}

function mergeObjectKeys(left: Record<string, unknown>, right: Record<string, unknown>) {
  const leftKeys = Object.keys(left),
    rightKeys = Object.keys(right);
  const rightIndexes = new Map(rightKeys.map((k, i) => [k, i]));
  const insertions = Array.from({ length: rightKeys.length + 1 }, () => [] as string[]);
  leftKeys.forEach((key, index) => {
    if (rightIndexes.has(key)) return;
    let prev: number | undefined, next: number | undefined;
    for (let c = index - 1; c >= 0; c--) {
      const candidate = rightIndexes.get(leftKeys[c]!);
      if (candidate !== undefined) {
        prev = candidate;
        break;
      }
    }
    for (let c = index + 1; c < leftKeys.length; c++) {
      const candidate = rightIndexes.get(leftKeys[c]!);
      if (candidate !== undefined) {
        next = candidate;
        break;
      }
    }
    let slot = rightKeys.length;
    if (prev !== undefined && next !== undefined) slot = prev < next ? next : prev + 1;
    else if (prev !== undefined) slot = prev + 1;
    else if (next !== undefined) slot = next;
    insertions[slot]!.push(key);
  });
  const result: string[] = [];
  rightKeys.forEach((k, i) => result.push(...insertions[i]!, k));
  result.push(...insertions[rightKeys.length]!);
  return result;
}

function buildKeyOrders(
  left: unknown,
  right: unknown,
  pointer = '',
  orders: KeyOrders = new Map(),
): KeyOrders {
  if (Array.isArray(left) && Array.isArray(right)) {
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      buildKeyOrders(left[i], right[i], childPointer(pointer, String(i)), orders);
    }
    return orders;
  }
  if (!isRecord(left) || !isRecord(right)) return orders;
  const keys = mergeObjectKeys(left, right);
  orders.set(pointer, keys);
  for (const k of keys) {
    if (Object.hasOwn(left, k) && Object.hasOwn(right, k)) {
      buildKeyOrders(left[k], right[k], childPointer(pointer, k), orders);
    }
  }
  return orders;
}

function renderJson(value: unknown, orders: KeyOrders = new Map()) {
  const lines: string[] = [];
  const locations = new Map<string, number>();
  function render(current: unknown, pointer: string, depth: number, prefix = '') {
    locations.set(pointer, lines.length + 1);
    const indent = '  '.repeat(depth);
    if (Array.isArray(current)) {
      lines.push(`${indent}${prefix}[`);
      current.forEach((item, index) => {
        const before = lines.length;
        render(item, childPointer(pointer, String(index)), depth + 1);
        lines[before] = `${'  '.repeat(depth + 1)}${lines[before]!.trimStart()}`;
        if (index < current.length - 1) lines[lines.length - 1] += ',';
      });
      lines.push(`${indent}]`);
      return;
    }
    if (isRecord(current)) {
      lines.push(`${indent}${prefix}{`);
      const preferred = orders.get(pointer) ?? Object.keys(current);
      const set = new Set(preferred);
      const keys = [
        ...preferred.filter((k) => Object.hasOwn(current, k)),
        ...Object.keys(current).filter((k) => !set.has(k)),
      ];
      keys.forEach((key, index) => {
        const before = lines.length;
        render(current[key], childPointer(pointer, key), depth + 1, `${stringify(key)}: `);
        lines[before] = `${'  '.repeat(depth + 1)}${lines[before]!.trimStart()}`;
        if (index < keys.length - 1) lines[lines.length - 1] += ',';
      });
      lines.push(`${indent}}`);
      return;
    }
    lines.push(`${indent}${prefix}${stringify(current) ?? 'null'}`);
  }
  render(value, '', 0);
  return { text: lines.join('\n'), locations };
}

export function presentJson(input: string): JsonPresentation {
  const value = parse(uncomment(input)) as unknown;
  return { value, ...renderJson(value) };
}

function describeValue(value: unknown): string {
  if (value === undefined) return 'undefined';
  const text = stringify(value);
  if (text === undefined) return String(value);
  return text.length > 64 ? text.slice(0, 61) + '…' : text;
}

export function compareJson(leftInput: string, rightInput: string, ignoreOrder = true) {
  const left = presentJson(leftInput),
    right = presentJson(rightInput);
  const orders = ignoreOrder
    ? buildKeyOrders(left.value, right.value)
    : new Map<string, string[]>();
  const lRender = renderJson(left.value, orders),
    rRender = renderJson(right.value, orders);
  left.text = lRender.text;
  left.locations = lRender.locations;
  right.text = rRender.text;
  right.locations = rRender.locations;

  const differences: StructuralDifference[] = [];
  function nearest(presentation: JsonPresentation, pointer: string) {
    let current = pointer;
    for (;;) {
      const found = presentation.locations.get(current);
      if (found !== undefined) return found;
      if (!current) return 1;
      const sep = current.lastIndexOf('/');
      current = sep <= 0 ? '' : current.slice(0, sep);
    }
  }
  function add(kind: StructuralDiffKind, pointer: string, lv?: unknown, rv?: unknown) {
    differences.push({
      kind,
      pointer: pointer || '/',
      originalLine: nearest(left, pointer),
      modifiedLine: nearest(right, pointer),
      originalValue: describeValue(lv),
      modifiedValue: describeValue(rv),
    });
  }
  function visit(a: unknown, b: unknown, pointer: string) {
    if (jsonType(a) !== jsonType(b)) {
      add('type-changed', pointer, a, b);
      return;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const p = childPointer(pointer, String(i));
        if (i >= a.length) add('added', p, undefined, b[i]);
        else if (i >= b.length) add('removed', p, a[i]);
        else visit(a[i], b[i], p);
      }
      return;
    }
    if (isRecord(a) && isRecord(b)) {
      const keys =
        orders.get(pointer) ??
        (ignoreOrder
          ? mergeObjectKeys(a, b)
          : Object.keys(a).concat(Object.keys(b).filter((k) => !Object.hasOwn(a, k))));
      for (const key of keys) {
        const p = childPointer(pointer, key);
        if (!Object.hasOwn(a, key)) add('added', p, undefined, b[key]);
        else if (!Object.hasOwn(b, key)) add('removed', p, a[key]);
        else visit(a[key], b[key], p);
      }
      return;
    }
    const equal =
      isLosslessNumber(a) && isLosslessNumber(b) ? a.toString() === b.toString() : Object.is(a, b);
    if (!equal) add('modified', pointer, a, b);
  }
  visit(left.value, right.value, '');
  return {
    leftText: left.text,
    rightText: right.text,
    differences,
    summary: {
      added: differences.filter((d) => d.kind === 'added').length,
      removed: differences.filter((d) => d.kind === 'removed').length,
      modified: differences.filter((d) => d.kind === 'modified').length,
      typeChanged: differences.filter((d) => d.kind === 'type-changed').length,
    },
  };
}
