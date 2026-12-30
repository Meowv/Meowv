import { lexExpression, MAX_EXPRESSION_LENGTH, normalizeExpression } from './expressionTokens';

export type Angle = 'deg' | 'rad';
export type CalcError =
  | 'empty'
  | 'invalid'
  | 'division_by_zero'
  | 'domain_error'
  | 'overflow'
  | 'precision'
  | 'not_finite';
type Repeat = { operator: string; operand: number };
type CalcResult = { ok: true; value: number; repeat?: Repeat } | { ok: false; error: CalcError };
type Value = { number: number; percent?: boolean; repeat?: Repeat };

export type MathNode =
  | { kind: 'literal' | 'constant'; text: string }
  | { kind: 'unary' | 'postfix' | 'call' | 'group'; text: string; operand: MathNode }
  | { kind: 'binary'; text: string; left: MathNode; right: MathNode };

const precedence = new Map([
  ['+', 1],
  ['-', 1],
  ['*', 2],
  ['/', 2],
  ['^', 3],
  ['root', 3],
  ['revpow', 3],
  ['logbase', 3],
]);
const numberPattern = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const constants = new Map([
  ['pi', Math.PI],
  ['e', Math.E],
]);
const trig = new Map<string, (value: number) => number>([
  ['sin', Math.sin],
  ['cos', Math.cos],
  ['tan', Math.tan],
  ['asin', Math.asin],
  ['acos', Math.acos],
  ['atan', Math.atan],
]);
const functions = new Map<string, (value: number) => number>([
  ['log10', Math.log10],
  ['log2', Math.log2],
  ['log', Math.log],
  ['ln', Math.log],
  ['sqrt', Math.sqrt],
  ['cbrt', Math.cbrt],
  ['abs', Math.abs],
  ['factorial', factorial],
  ['recip', (value) => 1 / value],
  ['exp', Math.exp],
  ['pow10', (value) => 10 ** value],
  ['pow2', (value) => 2 ** value],
  ['sinh', Math.sinh],
  ['cosh', Math.cosh],
  ['tanh', Math.tanh],
  ['asinh', Math.asinh],
  ['acosh', Math.acosh],
  ['atanh', Math.atanh],
]);

class CalculationError extends Error {
  constructor(readonly code: CalcError) {
    super(code);
  }
}

function fail(code: CalcError): never {
  throw new CalculationError(code);
}

export function parseMath(expression: string): MathNode {
  const input = normalizeExpression(expression);
  if (!input) fail('empty');
  if (input.length > MAX_EXPRESSION_LENGTH) fail('invalid');
  const tokens = lexExpression(input);
  let index = 0;

  function group(): MathNode {
    const operand = expressionAt(1);
    if (tokens[index++]?.kind !== 'close') fail('invalid');
    return operand;
  }

  function prefix(): MathNode {
    const token = tokens[index++];
    if (!token) return fail('invalid');
    const { kind, text } = token;
    if (kind === 'open') return { kind: 'group', text, operand: group() };
    if (text === '+' || text === '-') return { kind: 'unary', text, operand: expressionAt(3) };
    if (kind === 'number' && numberPattern.test(text)) return { kind: 'literal', text };
    if (constants.has(text)) return { kind: 'constant', text };
    if ((functions.has(text) || trig.has(text)) && tokens[index++]?.kind === 'open')
      return { kind: 'call', text, operand: group() };
    return fail('invalid');
  }

  function expressionAt(minimum: number): MathNode {
    let left = prefix();
    for (let token = tokens[index]; token; token = tokens[index]) {
      const text = token.text;
      if (text === '!' || text === '%') {
        index++;
        left = { kind: 'postfix', text, operand: left };
        continue;
      }
      const level = precedence.get(text) ?? 0;
      if (level < minimum) break;
      index++;
      left = { kind: 'binary', text, left, right: expressionAt(level === 3 ? level : level + 1) };
    }
    return left;
  }

  const node = expressionAt(1);
  if (index !== tokens.length) fail('invalid');
  return node;
}

export function tryParseMath(expression: string): MathNode | null {
  try {
    return parseMath(expression);
  } catch {
    return null;
  }
}

function finite(value: number): number {
  if (Number.isNaN(value)) fail('domain_error');
  if (!Number.isFinite(value)) fail('overflow');
  return value;
}

function factorial(value: number): number {
  if (!Number.isInteger(value) || value < 0) fail('domain_error');
  if (value > 170) fail('overflow');
  let result = 1;
  for (let factor = 2; factor <= value; factor++) result *= factor;
  return result;
}

function root(value: number, degree: number): number {
  if (degree === 0 || (value === 0 && degree < 0)) fail('domain_error');
  if (value < 0 && Number.isInteger(degree) && Math.abs(degree % 2) === 1)
    return -((-value) ** (1 / degree));
  return value ** (1 / degree);
}

function operation(operator: string, left: number, right: number): number {
  let value: number;
  switch (operator) {
    case '+':
      value = left + right;
      break;
    case '-':
      value = left - right;
      break;
    case '*':
      value = left * right;
      break;
    case '/':
      if (right === 0) return fail('division_by_zero');
      return finite(left / right);
    case '^':
      return finite(left ** right);
    case 'revpow':
      return finite(right ** left);
    case 'root':
      return finite(root(left, right));
    case 'logbase':
      if (!(left > 0 && right > 0 && right !== 1)) return fail('domain_error');
      return finite(Math.log(left) / Math.log(right));
    default:
      return fail('invalid');
  }
  finite(value);
  if (Number.isSafeInteger(left) && Number.isSafeInteger(right) && !Number.isSafeInteger(value))
    fail('precision');
  if (Number.isInteger(left) && Number.isInteger(right) && !Number.isSafeInteger(value)) {
    const a = BigInt(left);
    const b = BigInt(right);
    const exact = operator === '+' ? a + b : operator === '-' ? a - b : a * b;
    if (BigInt(value) !== exact) fail('precision');
  }
  return value;
}

function trigValue(name: string, value: number, angle: Angle): number {
  const fn = trig.get(name)!;
  if (name.startsWith('a')) return finite(fn(value) * (angle === 'deg' ? 180 / Math.PI : 1));
  const quarter = angle === 'deg' ? 90 : Math.PI / 2;
  const phase = value % (4 * quarter);
  const turns = phase / quarter;
  if (Number.isInteger(turns)) {
    const quadrant = (turns + 4) % 4;
    if (name === 'tan') return quadrant % 2 ? fail('domain_error') : 0;
    return (name === 'sin' ? [0, 1, 0, -1] : [1, 0, -1, 0])[quadrant]!;
  }
  return finite(fn(angle === 'deg' ? (phase * Math.PI) / 180 : phase));
}

function evaluateNode(node: MathNode, angle: Angle): Value {
  const { kind, text } = node;
  if (kind === 'literal') {
    const number = finite(Number(text));
    if (number === 0 && /[1-9]/.test(text.split('e')[0]!)) fail('overflow');
    if (!text.includes('e') && Number.isInteger(number) && !Number.isSafeInteger(number))
      fail('precision');
    return { number };
  }
  if (kind === 'constant') return { number: constants.get(text)! };
  if (node.kind === 'binary') {
    const left = evaluateNode(node.left, angle);
    const right = evaluateNode(node.right, angle);
    const relative = (text === '+' || text === '-') && right.percent;
    const operand = relative ? finite(left.number * right.number) : right.number;
    return { number: operation(text, left.number, operand), repeat: { operator: text, operand } };
  }
  if (!('operand' in node)) return fail('invalid');
  const value = evaluateNode(node.operand, angle);
  if (kind === 'group') return value;
  if (kind === 'unary')
    return { number: text === '-' ? -value.number : value.number, percent: value.percent };
  if (kind === 'postfix')
    return text === '%'
      ? { number: value.number / 100, percent: true }
      : { number: factorial(value.number) };
  if (trig.has(text)) return { number: trigValue(text, value.number, angle) };
  if (text === 'recip' && value.number === 0) fail('division_by_zero');
  if (['ln', 'log', 'log10', 'log2'].includes(text) && value.number <= 0) fail('domain_error');
  if (text === 'atanh' && Math.abs(value.number) >= 1) fail('domain_error');
  return { number: finite(functions.get(text)!(value.number)) };
}

export function repeatCalculation(value: number, repeat: Repeat): CalcResult {
  try {
    return { ok: true, value: operation(repeat.operator, value, repeat.operand), repeat };
  } catch (error) {
    return { ok: false, error: error instanceof CalculationError ? error.code : 'invalid' };
  }
}

/** 固定语法与函数表，算式始终作为数据解析。 */
export function evaluate(expression: string, angle: Angle = 'rad'): CalcResult {
  try {
    const value = evaluateNode(parseMath(expression), angle);
    return { ok: true, value: value.number, repeat: value.repeat };
  } catch (error) {
    return { ok: false, error: error instanceof CalculationError ? error.code : 'invalid' };
  }
}

/** 显示文本可以舍入，计算仍保留独立的原始值。 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1e15 || (value !== 0 && Math.abs(value) < 1e-7))
    return Number(value.toPrecision(12)).toExponential();
  if (Number.isSafeInteger(value)) return String(value);
  return String(Number(value.toPrecision(12)));
}
