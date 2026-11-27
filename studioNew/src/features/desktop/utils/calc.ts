type CalcError = 'empty' | 'invalid' | 'division_by_zero' | 'not_finite'
export type CalcResult = { ok: true; value: number } | { ok: false; error: CalcError }

function factorial(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 170) return Number.NaN
  let result = 1
  for (let factor = 2; factor <= value; factor++) result *= factor
  return result
}

const functions = new Map<string, (value: number) => number>([
  ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan],
  ['asin', Math.asin], ['acos', Math.acos], ['atan', Math.atan],
  ['log10', Math.log10], ['log', Math.log], ['ln', Math.log],
  ['sqrt', Math.sqrt], ['abs', Math.abs], ['factorial', factorial],
])
const constants = new Map([['pi', Math.PI], ['e', Math.E]])
const numberPattern = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i
const wordPattern = /^[a-z][a-z0-9]*/i

/** Parse arithmetic using fixed functions and constants, with no general-purpose evaluation. */
export function evaluate(expression: string): CalcResult {
  const input = expression.trim()
  if (!input) return { ok: false, error: 'empty' }
  if (input.length > 512) return { ok: false, error: 'invalid' }

  let cursor = 0
  let failure: CalcError | null = null

  function skipSpace(): void {
    while (cursor < input.length && /\s/.test(input[cursor]!)) cursor++
  }

  function readOperator(operators: string): string | undefined {
    skipSpace()
    const character = input[cursor]
    if (!character || !operators.includes(character)) return
    cursor++
    return character
  }

  function invalid(): number {
    failure ??= 'invalid'
    return Number.NaN
  }

  function parseExpression(): number {
    let result = parseTerm()
    while (!failure) {
      const operator = readOperator('+-')
      if (!operator) break
      const right = parseTerm()
      result = operator === '+' ? result + right : result - right
    }
    return result
  }

  function parseTerm(): number {
    let result = parsePower()
    while (!failure) {
      const operator = readOperator('*/%')
      if (!operator) break
      const right = parsePower()
      if (operator !== '*' && right === 0) {
        failure = 'division_by_zero'
        return Number.NaN
      }
      if (operator === '*') result *= right
      else if (operator === '/') result /= right
      else result %= right
    }
    return result
  }

  function parsePower(): number {
    const base = parseUnary()
    return !failure && readOperator('^') ? base ** parsePower() : base
  }

  function parseUnary(): number {
    const operator = readOperator('+-')
    if (!operator) return parsePrimary()
    const value = parseUnary()
    return operator === '-' ? -value : value
  }

  function parseGroup(): number {
    const value = parseExpression()
    return readOperator(')') ? value : invalid()
  }

  function parsePrimary(): number {
    if (readOperator('(')) return parseGroup()

    const remaining = input.slice(cursor)
    const literal = numberPattern.exec(remaining)?.[0]
    if (literal) {
      cursor += literal.length
      return Number(literal)
    }

    const word = wordPattern.exec(remaining)?.[0]?.toLowerCase()
    if (!word) return invalid()
    cursor += word.length
    const constant = constants.get(word)
    if (constant !== undefined) return constant

    const fn = functions.get(word)
    return fn && readOperator('(') ? fn(parseGroup()) : invalid()
  }

  const value = parseExpression()
  skipSpace()
  if (failure) return { ok: false, error: failure }
  if (cursor !== input.length) return { ok: false, error: 'invalid' }
  if (!Number.isFinite(value)) return { ok: false, error: 'not_finite' }
  return { ok: true, value }
}

/** Formats a result for display while trimming binary floating-point noise. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Number.isInteger(value)) return String(value)
  return String(Number(value.toPrecision(12)))
}
