import { lexExpression, MAX_EXPRESSION_LENGTH, normalizeExpression } from './expressionTokens';

export const RADICES = [2, 8, 10, 16] as const;
export const WORD_SIZES = [8, 16, 32, 64] as const;
export type Radix = (typeof RADICES)[number];
export type WordSize = (typeof WORD_SIZES)[number];
export type Signedness = 'signed' | 'unsigned';
export interface IntegerFormat {
  width: WordSize;
  signedness: Signedness;
}
export const DEFAULT_INTEGER_FORMAT: IntegerFormat = { width: 64, signedness: 'signed' };

const mask = (width: WordSize) => (1n << BigInt(width)) - 1n;
export const normalizeWord = (value: bigint, width: WordSize) => BigInt.asUintN(width, value);
export const normalize64 = (value: bigint) => normalizeWord(value, 64);
export const binaryWord = (value: bigint, width: WordSize) =>
  normalizeWord(value, width).toString(2).padStart(width, '0');
export const binary64 = (value: bigint) => binaryWord(value, 64);

export function integerValue(value: bigint, format: IntegerFormat): bigint {
  return format.signedness === 'signed'
    ? BigInt.asIntN(format.width, value)
    : normalizeWord(value, format.width);
}

export function formatInteger(
  value: bigint,
  radix: Radix,
  format = DEFAULT_INTEGER_FORMAT,
): string {
  return (radix === 10 ? integerValue(value, format) : normalizeWord(value, format.width))
    .toString(radix)
    .toUpperCase();
}

export function validDigits(value: string, radix: Radix): boolean {
  const digits = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i };
  return digits[radix].test(value);
}

const precedence = new Map([
  ['OR', 1],
  ['NOR', 1],
  ['XOR', 2],
  ['AND', 3],
  ['<<', 4],
  ['>>', 4],
  ['>>>', 4],
  ['+', 5],
  ['-', 5],
  ['*', 6],
  ['/', 6],
  ['MOD', 6],
]);

function flip(value: bigint, size: number, width: WordSize): bigint {
  if (size >= width) return value;
  const step = BigInt(size);
  const groupMask = (1n << step) - 1n;
  let result = 0n;
  for (let bit = 0n; bit < BigInt(width); bit += step)
    result = (result << step) | ((value >> bit) & groupMask);
  return result;
}

function literal(token: string, radix: Radix, width: WordSize): bigint {
  if (!validDigits(token, radix)) throw new SyntaxError();
  const prefix = { 2: '0b', 8: '0o', 10: '', 16: '0x' }[radix];
  const number = BigInt(prefix + token);
  if (number > mask(width)) throw new RangeError();
  return number;
}

/** 逐个转换数字 token。保留运算符、一元符号及未完成的输入。 */
export function convertProgramExpression(
  expression: string,
  from: Radix,
  to: Radix,
  width: WordSize = 64,
): string {
  return lexExpression(expression, true)
    .map((token) => {
      if (token.kind !== 'number') return token.text;
      return literal(token.text, from, width).toString(to).toUpperCase();
    })
    .join(' ');
}

function shift(value: bigint, amount: bigint, width: WordSize): bigint {
  return value >> (amount >= BigInt(width) ? BigInt(width) : amount);
}

export function evaluateProgrammer(
  expression: string,
  radix: Radix,
  format = DEFAULT_INTEGER_FORMAT,
):
  | { ok: true; value: bigint }
  | { ok: false; error: 'empty' | 'invalid' | 'division_by_zero' | 'not_finite' } {
  const input = normalizeExpression(expression);
  if (!input) return { ok: false, error: 'empty' };
  if (input.length > MAX_EXPRESSION_LENGTH) return { ok: false, error: 'invalid' };
  const tokens = lexExpression(input, true);
  const { width } = format;
  const normalize = (value: bigint) => normalizeWord(value, width);
  const mostSignificantBit = BigInt(width - 1);
  let index = 0;

  function unary(operator: string, value: bigint): bigint {
    switch (operator) {
      case '+':
        return value;
      case '-':
      case 'NEG':
        return -value;
      case 'NOT':
        return ~value;
      case 'SHL1':
        return value << 1n;
      case 'SHR1':
        return integerValue(value, format) >> 1n;
      case 'ROL':
        return (value << 1n) | (value >> mostSignificantBit);
      case 'ROR':
        return (value >> 1n) | ((value & 1n) << mostSignificantBit);
      case 'FLIP8':
        return flip(value, 8, width);
      case 'FLIP16':
        return flip(value, 16, width);
      default:
        throw new SyntaxError();
    }
  }

  function primary(): bigint {
    const token = tokens[index++];
    if (token?.kind === 'open') {
      const value = binary(1);
      if (tokens[index++]?.kind !== 'close') throw new SyntaxError();
      return value;
    }
    if (token?.kind === 'word' || token?.text === '+' || token?.text === '-')
      return normalize(unary(token.text, primary()));
    return literal(token?.text ?? '', radix, width);
  }

  function operation(operator: string, a: bigint, b: bigint): bigint {
    switch (operator) {
      case '+':
        return a + b;
      case '-':
        return a - b;
      case '*':
        return a * b;
      case '/':
        return integerValue(a, format) / integerValue(b, format);
      case 'MOD':
        return integerValue(a, format) % integerValue(b, format);
      case 'AND':
        return a & b;
      case 'OR':
        return a | b;
      case 'XOR':
        return a ^ b;
      case 'NOR':
        return ~(a | b);
      case '<<':
        return b >= BigInt(width) ? 0n : a << b;
      case '>>':
        return shift(integerValue(a, format), b, width);
      case '>>>':
        return shift(a, b, width);
      default:
        throw new SyntaxError();
    }
  }

  function binary(minimum: number): bigint {
    let left = primary();
    for (let token = tokens[index]; token; token = tokens[index]) {
      const operator = token.text;
      const level = precedence.get(operator) ?? 0;
      if (level < minimum) break;
      index++;
      const right = binary(level + 1);
      if ((operator === '/' || operator === 'MOD') && right === 0n)
        throw new RangeError('division_by_zero');
      left = normalize(operation(operator, left, right));
    }
    return left;
  }

  try {
    const value = binary(1);
    return index === tokens.length ? { ok: true, value } : { ok: false, error: 'invalid' };
  } catch (error) {
    if (error instanceof RangeError)
      return {
        ok: false,
        error: error.message === 'division_by_zero' ? 'division_by_zero' : 'not_finite',
      };
    return { ok: false, error: 'invalid' };
  }
}

const ASCII_CONTROL = [
  'NUL',
  'SOH',
  'STX',
  'ETX',
  'EOT',
  'ENQ',
  'ACK',
  'BEL',
  'BS',
  'TAB',
  'LF',
  'VT',
  'FF',
  'CR',
  'SO',
  'SI',
  'DLE',
  'DC1',
  'DC2',
  'DC3',
  'DC4',
  'NAK',
  'SYN',
  'ETB',
  'CAN',
  'EM',
  'SUB',
  'ESC',
  'FS',
  'GS',
  'RS',
  'US',
];

export function characterOf(value: bigint, unicode: boolean): string {
  const code = normalize64(value);
  if (code > (unicode ? 0x10ffffn : 127n) || (code >= 0xd800n && code <= 0xdfffn)) return '—';
  const point = Number(code);
  const glyph =
    ASCII_CONTROL[point] ??
    (point === 127 ? 'DEL' : point === 32 ? 'SPACE' : String.fromCodePoint(point));
  const label = 'U+' + point.toString(16).toUpperCase().padStart(4, '0');
  return unicode ? (/\p{C}/u.test(glyph) ? label : glyph + ' · ' + label) : glyph;
}
