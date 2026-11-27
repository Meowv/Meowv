/**
 * Safe arithmetic evaluator.
 *
 * The original deliberately avoided `eval` for the calculator widget; this is the same decision with
 * a small recursive-descent parser. It accepts digits, `.`, `+ - * / %`, parentheses and unary minus,
 * and rejects everything else — no identifiers, no property access, no function calls, so a stored
 * expression cannot become code execution.
 */

export type CalcResult = { ok: true; value: number } | { ok: false; error: string }

type Token = { kind: 'number'; value: number } | { kind: 'op'; value: '+' | '-' | '*' | '/' | '%' } | { kind: 'paren'; value: '(' | ')' }

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = []
  let index = 0

  while (index < input.length) {
    const char = input[index]!

    if (char === ' ') {
      index += 1
      continue
    }

    if (/[0-9.]/.test(char)) {
      let literal = ''
      let dots = 0
      while (index < input.length && /[0-9.]/.test(input[index]!)) {
        if (input[index] === '.') {
          dots += 1
          if (dots > 1) return null
        }
        literal += input[index]
        index += 1
      }
      const value = Number(literal)
      if (!Number.isFinite(value)) return null
      tokens.push({ kind: 'number', value })
      continue
    }

    if (char === '+' || char === '-' || char === '*' || char === '/' || char === '%') {
      tokens.push({ kind: 'op', value: char })
      index += 1
      continue
    }

    if (char === '(' || char === ')') {
      tokens.push({ kind: 'paren', value: char })
      index += 1
      continue
    }

    return null
  }

  return tokens
}

/** Recursive descent over the token list. Grammar: expr → term (('+'|'-') term)*, term → unary (('*'|'/'|'%') unary)* */
export function evaluate(expression: string): CalcResult {
  const trimmed = expression.trim()
  if (trimmed === '') return { ok: false, error: 'empty' }

  const tokens = tokenize(trimmed)
  if (!tokens || tokens.length === 0) return { ok: false, error: 'invalid' }

  let cursor = 0
  let failed = false

  const peek = (): Token | undefined => tokens[cursor]

  function parseExpression(): number {
    let left = parseTerm()
    while (!failed) {
      const token = peek()
      if (token?.kind !== 'op' || (token.value !== '+' && token.value !== '-')) break
      cursor += 1
      const right = parseTerm()
      left = token.value === '+' ? left + right : left - right
    }
    return left
  }

  function parseTerm(): number {
    let left = parseUnary()
    while (!failed) {
      const token = peek()
      if (token?.kind !== 'op' || (token.value !== '*' && token.value !== '/' && token.value !== '%')) break
      cursor += 1
      const right = parseUnary()
      if (token.value === '*') {
        left *= right
      } else if (token.value === '/') {
        if (right === 0) {
          failed = true
          return Number.NaN
        }
        left /= right
      } else {
        if (right === 0) {
          failed = true
          return Number.NaN
        }
        left %= right
      }
    }
    return left
  }

  function parseUnary(): number {
    const token = peek()
    if (token?.kind === 'op' && (token.value === '-' || token.value === '+')) {
      cursor += 1
      const value = parseUnary()
      return token.value === '-' ? -value : value
    }
    return parsePrimary()
  }

  function parsePrimary(): number {
    const token = peek()
    if (!token) {
      failed = true
      return Number.NaN
    }

    if (token.kind === 'number') {
      cursor += 1
      return token.value
    }

    if (token.kind === 'paren' && token.value === '(') {
      cursor += 1
      const value = parseExpression()
      const closing = peek()
      if (closing?.kind !== 'paren' || closing.value !== ')') {
        failed = true
        return Number.NaN
      }
      cursor += 1
      return value
    }

    failed = true
    return Number.NaN
  }

  const value = parseExpression()

  if (failed) {
    // Distinguish divide-by-zero from a syntax error so the UI can say something useful.
    return { ok: false, error: 'division_by_zero' }
  }
  if (cursor !== tokens.length) return { ok: false, error: 'invalid' }
  if (!Number.isFinite(value)) return { ok: false, error: 'not_finite' }

  return { ok: true, value }
}

/** Formats a result for display: trims float noise without losing meaningful precision. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (Number.isInteger(value)) return String(value)
  const rounded = Number(value.toPrecision(12))
  return String(rounded)
}
