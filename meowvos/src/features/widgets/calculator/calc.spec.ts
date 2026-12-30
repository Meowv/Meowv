import { describe, expect, it } from 'vitest';
import { evaluate, formatNumber, repeatCalculation } from './calc';

/**
 * 计算器解析器测试。
 *
 * 计算器是唯一可能带来安全问题的组件：原实现刻意避开 `eval`。
 * 这些用例同时固定运算行为与拒绝行为，防止以后有人“简化”回 `eval` 而测试不失败。
 */

function value(expression: string): number {
  const result = evaluate(expression);
  expect(result.ok, `${expression} → ${JSON.stringify(result)}`).toBe(true);
  return (result as { ok: true; value: number }).value;
}

describe('evaluate · arithmetic', () => {
  it('adds and subtracts', () => {
    expect(value('1+2')).toBe(3);
    expect(value('10-4')).toBe(6);
    expect(value('1+2-3')).toBe(0);
  });

  it('multiplies and divides with correct precedence', () => {
    expect(value('2+3*4')).toBe(14);
    expect(value('(2+3)*4')).toBe(20);
    expect(value('8/2/2')).toBe(2);
  });

  it('uses postfix and relative percentages', () => {
    expect(value('50%')).toBe(0.5);
    expect(value('200+10%')).toBe(220);
    expect(value('200−10%')).toBe(180);
    expect(value('200×10%')).toBe(20);
    expect(value('200÷10%')).toBe(2000);
    expect(evaluate('10%3').ok).toBe(false);
  });

  it('repeats the final operation and scrubs rounding only at display time', () => {
    const first = evaluate('5+3');
    expect(first.ok && first.repeat && repeatCalculation(first.value, first.repeat)).toMatchObject({
      value: 11,
    });
    const third = evaluate('1/3');
    expect(third.ok && value(String(third.value) + '*3')).toBe(1);
  });

  it('handles decimals', () => {
    expect(value('0.1+0.2')).toBeCloseTo(0.3, 10);
    expect(value('.5*4')).toBe(2);
  });

  it('handles unary minus', () => {
    expect(value('-5+2')).toBe(-3);
    expect(value('3*-2')).toBe(-6);
    expect(value('-(2+3)')).toBe(-5);
  });

  it('ignores spaces', () => {
    expect(value(' 1 + 2 * 3 ')).toBe(7);
  });

  it('handles deeply nested parentheses', () => {
    expect(value('((((1+2))))*2')).toBe(6);
  });
});

describe('evaluate · scientific functions', () => {
  it('handles right-associative powers and scientific notation', () => {
    expect(value('2^3^2')).toBe(512);
    expect(value('-2^2')).toBe(-4);
    expect(value('(-2)^2')).toBe(4);
    expect(value('2^-2')).toBe(0.25);
    expect(value('2*3^2')).toBe(18);
    expect(value('1e-7*1e7')).toBe(1);
  });

  it('evaluates allowlisted functions and constants', () => {
    expect(value('sqrt(81) + log10(100) + factorial(4)')).toBe(35);
    expect(value('sin(pi/2) + ln(e)')).toBeCloseTo(2);
    expect(value('abs(-3)')).toBe(3);
    expect(value('27 root 3')).toBeCloseTo(3);
    expect(value('64 logbase 2')).toBe(6);
    expect(value('2 revpow 3')).toBe(9);
    expect(value('4!')).toBe(24);
    expect(evaluate('sin(30)', 'deg')).toMatchObject({ ok: true, value: expect.closeTo(0.5) });
    expect(evaluate('asin(1)', 'deg')).toMatchObject({ ok: true, value: 90 });
  });

  it('rejects domain errors, calls to inherited properties and oversized input', () => {
    expect(evaluate('sqrt(-1)')).toMatchObject({ ok: false, error: 'domain_error' });
    expect(evaluate('constructor(1)')).toMatchObject({ ok: false, error: 'invalid' });
    expect(evaluate('1+'.repeat(256) + '1')).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('rejects invalid intermediate values before another operation can mask them', () => {
    expect(evaluate('sqrt(-1)^0')).toMatchObject({ error: 'domain_error' });
    expect(evaluate('1 logbase 0')).toMatchObject({ error: 'domain_error' });
    expect(evaluate('1 / 1e309')).toMatchObject({ error: 'overflow' });
    expect(evaluate('9007199254740992+1')).toMatchObject({ error: 'precision' });
    expect(evaluate('9007199254740991+1')).toMatchObject({ error: 'precision' });
    expect(evaluate('1e20+1')).toMatchObject({ error: 'precision' });
  });

  it('evaluates quadrantal angles and keeps valid small values', () => {
    expect(evaluate('cos(90)', 'deg')).toMatchObject({ value: 0 });
    expect(evaluate('cos(-270)', 'deg')).toMatchObject({ value: 0 });
    expect(evaluate('tan(90)', 'deg')).toMatchObject({ error: 'domain_error' });
    expect(evaluate('tan(3*pi/2)', 'rad')).toMatchObject({ error: 'domain_error' });
    expect(evaluate('sin(pi/2)', 'rad')).toMatchObject({ value: 1 });
    expect(value('sin(1e-16)')).toBe(1e-16);
  });
});

describe('evaluate · rejection', () => {
  it('rejects an empty expression', () => {
    expect(evaluate('')).toMatchObject({ ok: false, error: 'empty' });
    expect(evaluate('   ')).toMatchObject({ ok: false, error: 'empty' });
  });

  it('rejects division by zero instead of returning Infinity', () => {
    expect(evaluate('1/0')).toMatchObject({ ok: false, error: 'division_by_zero' });
    expect(evaluate('1/0%')).toMatchObject({ ok: false, error: 'division_by_zero' });
  });

  it('rejects unbalanced parentheses', () => {
    expect(evaluate('(1+2')).toMatchObject({ ok: false });
    expect(evaluate('1+2)')).toMatchObject({ ok: false });
  });

  it('rejects a dangling operator', () => {
    expect(evaluate('1+')).toMatchObject({ ok: false });
    expect(evaluate('*2')).toMatchObject({ ok: false });
  });

  it('rejects two dots in one number', () => {
    expect(evaluate('1.2.3')).toMatchObject({ ok: false });
  });

  it('rejects identifiers, so a stored expression cannot execute anything', () => {
    for (const input of ['alert(1)', 'window.location', 'constructor', 'this.x', 'a+b', '1..2']) {
      expect(evaluate(input).ok, input).toBe(false);
    }
  });

  it('rejects non-ASCII digits and separators rather than coercing', () => {
    expect(evaluate('１+２').ok).toBe(false);
    expect(evaluate('1,000').ok).toBe(false);
  });
});

describe('formatNumber', () => {
  it('prints integers without a decimal point', () => {
    expect(formatNumber(3)).toBe('3');
    expect(formatNumber(-0)).toBe('0');
  });

  it('trims binary float noise', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(1 / 3)).toBe('0.333333333333');
  });

  it('never prints Infinity or NaN', () => {
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—');
    expect(formatNumber(Number.NaN)).toBe('—');
  });
});
