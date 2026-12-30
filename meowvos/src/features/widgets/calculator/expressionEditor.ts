import { isUnarySign, lexExpression, MATH_OPERATORS, PROGRAM_OPERATORS } from './expressionTokens';

export function closeGroups(expression: string): string {
  let depth = 0;
  for (const char of expression) {
    if (char === '(') depth++;
    if (char === ')') depth--;
  }
  return depth > 0 ? expression + ')'.repeat(depth) : expression;
}

export function lastOperand(expression: string, programmer: boolean) {
  const tokens = lexExpression(expression, programmer);
  let index = tokens.length - 1;
  while (tokens[index]?.text === '%' || tokens[index]?.text === '!') index--;
  const token = tokens[index];
  if (!token) return;
  if (token.kind === 'close') {
    let depth = 1;
    while (index > 0 && depth > 0) {
      const previous = tokens[--index];
      if (previous?.kind === 'close') depth++;
      if (previous?.kind === 'open') depth--;
    }
    if (depth) return;
    if (tokens[index - 1]?.kind === 'word') index--;
  } else if (token.kind === 'number') {
    if (!programmer && (token.text === '.' || /e[+-]?$/.test(token.text))) return;
  } else if (programmer || !['pi', 'e'].includes(token.text)) return;

  while (isUnarySign(tokens, index - 1)) index--;
  return tokens[index]?.start;
}

export function toggleExpressionSign(expression: string): string {
  const start = lastOperand(expression, false) ?? expression.length;
  const tokens = lexExpression(expression);
  const index = tokens.findIndex((token) => token.start === start);
  const sign = index === -1 ? tokens.length - 1 : index;
  const token = tokens[sign];
  if (token && isUnarySign(tokens, sign)) {
    // Preserve whitespace around word operators, even for hand-typed expressions.
    const before = expression.slice(0, token.start);
    const after = expression.slice(token.end);
    if (token.text === '+') return before + '-' + after;
    const separator = /[a-z]$/i.test(before) && /^[a-z\d]/i.test(after) ? ' ' : '';
    return before + separator + after;
  }
  return expression.slice(0, start) + '-' + expression.slice(start);
}

export function backspaceExpression(expression: string, programmer: boolean): string {
  const tokens = lexExpression(expression, programmer);
  const token = tokens.at(-1);
  if (!token) return '';
  const previous = tokens.at(-2);
  if (token.kind === 'open' && previous?.kind === 'word')
    return expression.slice(0, previous.start);
  if (token.kind === 'operator' && token.text.length > 1)
    return expression.slice(0, token.start).trimEnd();
  return expression.slice(0, token.end - 1);
}

export function appendExpression(expression: string, value: string, programmer: boolean): string {
  const tokens = lexExpression(expression, programmer);
  const last = tokens.at(-1);
  const previous = tokens.at(-2);
  const raw = expression.trimEnd();
  const operators = programmer ? PROGRAM_OPERATORS : MATH_OPERATORS;
  const lastIsNumber = last?.kind === 'number';
  const pendingExponent = !programmer && lastIsNumber && /e[+-]?$/i.test(last.text);
  if (pendingExponent) {
    if (/^\d+$/.test(value)) return raw + value;
    if (value === '-' || value === '+') return raw.replace(/[+-]?$/, value);
    return expression;
  }

  if (operators.has(value)) {
    const text = value.length > 1 ? ' ' + value + ' ' : value;
    if (!last || last.kind === 'open') return value === '-' ? raw + '-' : expression;
    if (last.kind !== 'operator' || last.text === '%' || last.text === '!') return raw + text;
    if (isUnarySign(tokens, tokens.length - 1)) {
      if (previous?.kind !== 'operator') return expression;
      return expression.slice(0, previous.start).trimEnd() + text;
    }
    // A minus after a multiplicative operator starts the next signed operand.
    if (value === '-' && last.text !== '+' && last.text !== '-') return raw + '-';
    return expression.slice(0, last.start).trimEnd() + text;
  }

  if (value === '.' && !programmer) {
    if (!lastIsNumber) {
      const multiply =
        last?.kind === 'close' || (last && ['e', 'pi', '%', '!'].includes(last.text));
      return raw + (multiply ? '*' : '') + '0.';
    }
    if (/[.e]/i.test(last.text)) return expression;
  }
  if (/^\d+$/.test(value) && lastIsNumber && /^0+$/.test(last.text))
    return expression.slice(0, last.start) + (value.replace(/^0+(?=\d)/, '') || '0');
  if (
    !programmer &&
    (/^\d+$/.test(value) || value === '(') &&
    (last?.kind === 'close' ||
      (last && ['e', 'pi', '%', '!'].includes(last.text)) ||
      (value === '(' && lastIsNumber))
  )
    return raw + '*' + value;
  return expression + value;
}

export function appendExponent(expression: string): string {
  const last = lexExpression(expression).at(-1);
  return last?.kind === 'number' && /^(?:\d+\.?\d*|\.\d+)$/.test(last.text)
    ? expression.trimEnd() + 'e'
    : expression;
}
