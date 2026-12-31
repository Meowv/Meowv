import { activeLocale, intlLocale, defaultT } from '@/i18n';
export type Operator = '+' | '-' | '*' | '/' | '(' | ')';
type Token = { type: 'number'; value: number } | { type: Operator; value: Operator };
export type CalculationResult =
  { valid: true; mode: 'formula' | 'sum'; value: number } | { valid: false; error: string };

export interface LineResult {
  line: number;
  source: string;
  result: CalculationResult;
}

function normalizeText(text: string): string {
  return text
    .replace(/[０-９]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 65248))
    .replace(/[＋]/g, '+')
    .replace(/[－−]/g, '-')
    .replace(/[×＊]/g, '*')
    .replace(/[÷／]/g, '/')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .replace(/[，]/g, ',')
    .replace(/[．]/g, '.');
}

function readNumber(text: string, start: number): { raw: string; end: number } | null {
  const matched = text.slice(start).match(/^(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)/);
  return matched ? { raw: matched[0], end: start + matched[0].length } : null;
}

function tokenize(text: string): {
  tokens: Token[];
  hasNumber: boolean;
  hasExpressionSymbol: boolean;
} {
  const source = normalizeText(text);
  const tokens: Token[] = [];
  let hasNumber = false;
  let hasExpressionSymbol = false;
  let position = 0;

  while (position < source.length) {
    const character = source.charAt(position);
    const number = readNumber(source, position);
    if (number) {
      tokens.push({ type: 'number', value: Number(number.raw.replace(/,/g, '')) });
      hasNumber = true;
      position = number.end;
    } else if ('+-*/()'.includes(character)) {
      const operator = character as Operator;
      tokens.push({ type: operator, value: operator });
      hasExpressionSymbol = true;
      position += 1;
    } else {
      position += 1;
    }
  }

  return { tokens, hasNumber, hasExpressionSymbol };
}

class ExpressionParser {
  private position = 0;

  constructor(private readonly tokens: readonly Token[]) {}

  private current(): Token | undefined {
    return this.tokens[this.position];
  }

  private consume(type: Operator): Token | null {
    const token = this.current();
    if (!token || token.type !== type) return null;
    this.position += 1;
    return token;
  }

  parse(): number {
    const value = this.parseExpression();
    if (this.current()) throw new Error(defaultT('tools.calculation-paper.errorIncomplete'));
    if (!Number.isFinite(value))
      throw new Error(defaultT('tools.calculation-paper.errorNotFinite'));
    return value;
  }

  private parseExpression(): number {
    let value = this.parseTerm();
    let token = this.current();
    while (token && (token.type === '+' || token.type === '-')) {
      this.position += 1;
      const right = this.parseTerm();
      value = token.type === '+' ? value + right : value - right;
      token = this.current();
    }
    return value;
  }

  private parseTerm(): number {
    let value = this.parseFactor();
    let token = this.current();
    while (token && (token.type === '*' || token.type === '/')) {
      this.position += 1;
      const right = this.parseFactor();
      if (token.type === '/' && right === 0)
        throw new Error(defaultT('tools.calculation-paper.errorDivZero'));
      value = token.type === '*' ? value * right : value / right;
      token = this.current();
    }
    return value;
  }

  private parseFactor(): number {
    const token = this.current();
    if (!token) throw new Error(defaultT('tools.calculation-paper.errorMissingOperand'));

    if (token.type === '+' || token.type === '-') {
      this.position += 1;
      const value = this.parseFactor();
      return token.type === '-' ? -value : value;
    }
    if (token.type === 'number') {
      this.position += 1;
      return token.value;
    }
    if (token.type === '(') {
      this.position += 1;
      const value = this.parseExpression();
      if (!this.consume(')'))
        throw new Error(defaultT('tools.calculation-paper.errorMissingParen'));
      return value;
    }
    throw new Error(defaultT('tools.calculation-paper.errorMissingOperand'));
  }
}

export function calculateLine(text: string): CalculationResult {
  const parsed = tokenize(text);
  if (!parsed.hasNumber)
    return { valid: false, error: defaultT('tools.calculation-paper.errorNoNumber') };

  if (parsed.hasExpressionSymbol) {
    try {
      return { valid: true, mode: 'formula', value: new ExpressionParser(parsed.tokens).parse() };
    } catch (error) {
      return {
        valid: false,
        error:
          error instanceof Error
            ? error.message
            : defaultT('tools.calculation-paper.errorFormulaIncomplete'),
      };
    }
  }

  return {
    valid: true,
    mode: 'sum',
    value: parsed.tokens.reduce(
      (total, token) => total + (token.type === 'number' ? token.value : 0),
      0,
    ),
  };
}

export function formatNumber(value: number): string {
  let rounded = Math.round((value + Number.EPSILON) * 1_000_000_000_000) / 1_000_000_000_000;
  if (Math.abs(rounded) < 0.000_000_000_001) rounded = 0;
  return rounded.toLocaleString(intlLocale(activeLocale.value), {
    useGrouping: false,
    maximumFractionDigits: 12,
  });
}
