export type Radix = 8 | 10 | 16
const MASK = (1n << 64n) - 1n
export const normalize64 = (value: bigint) => BigInt.asUintN(64, value)
export const signed64 = (value: bigint) => BigInt.asIntN(64, value)
export const binary64 = (value: bigint) => normalize64(value).toString(2).padStart(64, '0')

export function formatInteger(value: bigint, radix: Radix): string {
  return (radix === 10 ? signed64(value) : normalize64(value)).toString(radix).toUpperCase()
}

export function validDigits(value: string, radix: Radix): boolean {
  return (radix === 8 ? /^[0-7]+$/ : radix === 10 ? /^\d+$/ : /^[0-9a-f]+$/i).test(value)
}

const precedence: Readonly<Record<string, number>> = {
  OR: 1, NOR: 1, XOR: 2, AND: 3, '<<': 4, '>>': 4,
  '+': 5, '-': 5, '*': 6, '/': 6, MOD: 6,
}

function flip(value: bigint, size: bigint): bigint {
  const mask = (1n << size) - 1n
  let result = 0n
  for (let bit = 0n; bit < 64n; bit += size) result = (result << size) | ((value >> bit) & mask)
  return result
}

const unaryOps = new Map<string, (value: bigint) => bigint>([
  ['NOT', value => ~value], ['NEG', value => -value],
  ['SHL1', value => value << 1n], ['SHR1', value => value >> 1n],
  ['ROL', value => (value << 1n) | (value >> 63n)],
  ['ROR', value => (value >> 1n) | ((value & 1n) << 63n)],
  ['FLIP8', value => flip(value, 8n)], ['FLIP16', value => flip(value, 16n)],
])

function binaryOperation(operator: string, a: bigint, b: bigint, radix: Radix): bigint {
  const left = radix === 10 ? signed64(a) : a
  const right = radix === 10 ? signed64(b) : b
  switch (operator) {
    case '+': return a + b
    case '-': return a - b
    case '*': return a * b
    case '/': return left / right
    case 'MOD': return left % right
    case 'AND': return a & b
    case 'OR': return a | b
    case 'XOR': return a ^ b
    case 'NOR': return ~(a | b)
    case '<<': return b >= 64n ? 0n : a << b
    case '>>': return b >= 64n ? 0n : a >> b
    default: throw new SyntaxError()
  }
}

function tokenize(expression: string): string[] {
  return expression.toUpperCase().match(/<<|>>|[A-Z0-9]+|[^\s]/g) ?? []
}

function literal(token: string, radix: Radix): bigint {
  if (!validDigits(token, radix)) throw new SyntaxError()
  const number = BigInt(radix === 16 ? '0x' + token : radix === 8 ? '0o' + token : token)
  if (number > MASK) throw new RangeError()
  return number
}

export function convertProgramExpression(expression: string, from: Radix, to: Radix): string {
  return tokenize(expression).map(token => validDigits(token, from)
    ? (to === 10 ? literal(token, from).toString() : formatInteger(literal(token, from), to))
    : token).join(' ')
}

export function evaluateProgrammer(expression: string, radix: Radix):
  { ok: true; value: bigint } | { ok: false; error: 'empty' | 'invalid' | 'division_by_zero' | 'not_finite' } {
  if (!expression.trim()) return { ok: false, error: 'empty' }
  if (expression.length > 512) return { ok: false, error: 'invalid' }
  const tokens = tokenize(expression)
  let index = 0

  function primary(): bigint {
    const token = tokens[index++] ?? ''
    if (token === '(') {
      const value = binary(1)
      if (tokens[index++] !== ')') throw new SyntaxError()
      return value
    }
    if (token === '+' || token === '-') {
      const value = primary()
      return normalize64(token === '-' ? -value : value)
    }
    const operation = unaryOps.get(token)
    if (operation) return normalize64(operation(primary()))
    return literal(token, radix)
  }

  function binary(minimum: number): bigint {
    let left = primary()
    for (let operator = tokens[index] ?? ''; (precedence[operator] ?? 0) >= minimum; operator = tokens[index] ?? '') {
      index++
      const right = binary(precedence[operator]! + 1)
      if ((operator === '/' || operator === 'MOD') && right === 0n)
        throw new RangeError('division_by_zero')
      left = normalize64(binaryOperation(operator, left, right, radix))
    }
    return left
  }

  try {
    const value = binary(1)
    return index === tokens.length ? { ok: true, value } : { ok: false, error: 'invalid' }
  } catch (error) {
    if (error instanceof RangeError) return { ok: false, error: error.message === 'division_by_zero' ? 'division_by_zero' : 'not_finite' }
    return { ok: false, error: 'invalid' }
  }
}

const ASCII_CONTROL = ['NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL', 'BS', 'TAB', 'LF', 'VT', 'FF',
  'CR', 'SO', 'SI', 'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB', 'CAN', 'EM', 'SUB', 'ESC',
  'FS', 'GS', 'RS', 'US']

export function characterOf(value: bigint, unicode: boolean): string {
  const code = normalize64(value)
  if (code > (unicode ? 0x10ffffn : 127n) || (code >= 0xd800n && code <= 0xdfffn)) return '—'
  const point = Number(code)
  const glyph = ASCII_CONTROL[point] ?? (point === 127 ? 'DEL' : point === 32 ? 'SPACE' : String.fromCodePoint(point))
  const label = 'U+' + point.toString(16).toUpperCase().padStart(4, '0')
  return unicode ? (/\p{C}/u.test(glyph) ? label : glyph + ' · ' + label) : glyph
}
