export type ExpressionToken = {
  kind: 'number' | 'word' | 'operator' | 'open' | 'close' | 'invalid';
  text: string;
  start: number;
  end: number;
};

const mathPattern = /(?:\d+\.?\d*|\.\d*|\.)(?:e[+-]?\d*)?|[a-z][a-z0-9]*|[^\s]/gi;
const programmerPattern = />>>|<<|>>|[a-z0-9]+|[^\s]/gi;
export const MATH_OPERATORS = new Set(['+', '-', '*', '/', '^', 'root', 'logbase', 'revpow']);
export const PROGRAM_OPERATORS = new Set([
  '+',
  '-',
  '*',
  '/',
  'AND',
  'OR',
  'NOR',
  'XOR',
  'MOD',
  '<<',
  '>>',
  '>>>',
]);
export const MAX_EXPRESSION_LENGTH = 512;

export function normalizeExpression(value: string): string {
  return value
    .trim()
    .replace(/[×÷−π]/g, (char) => ({ '×': '*', '÷': '/', '−': '-', π: 'pi' })[char]!);
}

export function lexExpression(value: string, programmer = false): ExpressionToken[] {
  const operators = programmer ? PROGRAM_OPERATORS : MATH_OPERATORS;
  return Array.from(value.matchAll(programmer ? programmerPattern : mathPattern), (match) => {
    const text = programmer ? match[0].toUpperCase() : match[0].toLowerCase();
    const kind =
      text === '('
        ? 'open'
        : text === ')'
          ? 'close'
          : operators.has(text) || text === '%' || text === '!'
            ? 'operator'
            : (programmer ? /^[0-9a-f]+$/i : /^[\d.]/).test(text)
              ? 'number'
              : /^[a-z]/i.test(text)
                ? 'word'
                : 'invalid';
    return { kind, text, start: match.index, end: match.index + match[0].length };
  });
}

export function isUnarySign(tokens: readonly ExpressionToken[], index: number): boolean {
  const text = tokens[index]?.text;
  const previous = tokens[index - 1];
  return (
    (text === '-' || text === '+') &&
    (!previous ||
      previous.kind === 'open' ||
      (previous.kind === 'operator' && previous.text !== '!' && previous.text !== '%'))
  );
}
