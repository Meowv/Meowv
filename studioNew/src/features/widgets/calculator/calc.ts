export type Angle = 'deg' | 'rad'
export type CalcError = 'empty' | 'invalid' | 'division_by_zero' | 'not_finite'

type Repeat = { operator: string; operand: number }
type CalcResult = { ok: true; value: number; repeat?: Repeat } | { ok: false; error: CalcError }
type Value = { number: number; percent?: boolean; repeat?: Repeat }

function factorial(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 170) return NaN
  let result = 1
  for (let factor = 2; factor <= value; factor++) result *= factor
  return result
}

const functions = new Map<string, (value: number) => number>([
  ['log10', Math.log10], ['log2', Math.log2], ['log', Math.log], ['ln', Math.log],
  ['sqrt', Math.sqrt], ['cbrt', Math.cbrt], ['abs', Math.abs], ['factorial', factorial],
  ['recip', value => 1 / value], ['exp', Math.exp], ['pow10', value => 10 ** value],
  ['pow2', value => 2 ** value], ['sinh', Math.sinh], ['cosh', Math.cosh], ['tanh', Math.tanh],
  ['asinh', Math.asinh], ['acosh', Math.acosh], ['atanh', Math.atanh],
])

const trig = new Map<string, (value: number) => number>([
  ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan],
  ['asin', Math.asin], ['acos', Math.acos], ['atan', Math.atan],
])
const constants = new Map([['pi', Math.PI], ['e', Math.E]])
export const numberPattern = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i

export function normalizeExpression(value: string): string {
  return value.trim().replace(/[×÷−π]/g, char => ({ '×': '*', '÷': '/', '−': '-', 'π': 'pi' })[char]!)
}

function root(value: number, degree: number): number {
  if (degree === 0) return NaN
  if (value < 0 && Number.isInteger(degree) && Math.abs(degree % 2) === 1)
    return -((-value) ** (1 / degree))
  return value ** (1 / degree)
}

function operation(operator: string, left: number, right: number): number {
  switch (operator) {
    case '+': return left + right
    case '-': return left - right
    case '*': return left * right
    case '/': return left / right
    case '^': return left ** right
    case 'revpow': return right ** left
    case 'root': return root(left, right)
    case 'logbase': return Math.log(left) / Math.log(right)
    default: return NaN
  }
}

function checked(value: number, repeat?: Repeat): CalcResult {
  return Number.isFinite(value) ? { ok: true, value, repeat } : { ok: false, error: 'not_finite' }
}

export function repeatCalculation(value: number, repeat: Repeat): CalcResult {
  return checked(operation(repeat.operator, value, repeat.operand), repeat)
}

/** 固定语法与函数表，算式始终作为数据解析。 */
export function evaluate(expression: string, angle: Angle = 'rad'): CalcResult {
  const input = normalizeExpression(expression)
  if (!input) return { ok: false, error: 'empty' }
  if (input.length > 512) return { ok: false, error: 'invalid' }
  let cursor = 0
  let failure: CalcError | undefined

  function rest(): string {
    while (/\s/.test(input[cursor] ?? '')) cursor++
    return input.slice(cursor)
  }

  function read(pattern: RegExp): string | undefined {
    const token = pattern.exec(rest())?.[0]
    if (token) cursor += token.length
    return token
  }

  function fail(error: CalcError = 'invalid'): Value {
    failure ??= error
    return { number: NaN }
  }

  function apply(operator: string, left: Value, right: Value): Value {
    const relative = (operator === '+' || operator === '-') && right.percent
    const operand = relative ? left.number * right.number : right.number
    if (operator === '/' && operand === 0) return fail('division_by_zero')
    return {
      number: operation(operator, left.number, operand),
      repeat: { operator, operand },
    }
  }

  function binary(next: () => Value, operators: RegExp): Value {
    let left = next()
    while (!failure) {
      const operator = read(operators)
      if (!operator) break
      left = apply(operator, left, next())
    }
    return left
  }

  function sum(): Value {
    return binary(() => binary(unary, /^[*/]/), /^[+-]/)
  }

  function unary(): Value {
    const sign = read(/^[+-]/)
    if (!sign) return power()
    const value = unary()
    return { number: sign === '-' ? -value.number : value.number, percent: value.percent }
  }

  function power(): Value {
    let value = primary()
    while (!failure) {
      const suffix = read(/^[%!]/)
      if (!suffix) break
      value = suffix === '%' ? { number: value.number / 100, percent: true } : { number: factorial(value.number) }
    }
    const operator = !failure && read(/^(?:\^|revpow\b|root\b|logbase\b)/)
    return operator ? apply(operator, value, unary()) : value
  }

  function group(): Value {
    const value = sum()
    return read(/^\)/) ? value : fail()
  }

  function primary(): Value {
    if (read(/^\(/)) return group()
    const literal = read(numberPattern)
    if (literal) return { number: Number(literal) }
    const word = read(/^[a-z][a-z0-9]*/i)?.toLowerCase()
    if (!word) return fail()
    const constant = constants.get(word)
    if (constant !== undefined) return { number: constant }
    const fn = functions.get(word)
    const trigFn = trig.get(word)
    if (!(fn || trigFn) || !read(/^\(/)) return fail()
    const argument = group().number
    if (fn) return word === 'recip' && argument === 0 ? fail('division_by_zero') : { number: fn(argument) }
    if (angle === 'rad') return { number: trigFn!(argument) }
    return { number: word.startsWith('a') ? trigFn!(argument) * 180 / Math.PI : trigFn!(argument * Math.PI / 180) }
  }

  const value = sum()
  if (failure) return { ok: false, error: failure }
  if (rest()) return { ok: false, error: 'invalid' }
  return checked(value.number, value.repeat)
}

/** 显示文本可以舍入，计算仍保留独立的原始值。 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Number.isSafeInteger(value)) return String(value)
  return String(Number(value.toPrecision(12)))
}
