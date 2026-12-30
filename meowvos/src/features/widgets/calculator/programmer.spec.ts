import { expect, it } from 'vitest';
import {
  binary64,
  characterOf,
  convertProgramExpression,
  evaluateProgrammer,
  formatInteger,
  validDigits,
  type Radix,
} from './programmer';

function integer(expression: string, radix: Radix = 16): bigint {
  const answer = evaluateProgrammer(expression, radix);
  if (!answer.ok) throw new Error(answer.error);
  return answer.value;
}

it('retains all 64 bits, displays signed decimal and wraps overflow', () => {
  const max = integer('FFFFFFFFFFFFFFFF');
  expect(max).toBe(18446744073709551615n);
  expect(binary64(max)).toBe('1'.repeat(64));
  expect(formatInteger(max, 10)).toBe('-1');
  expect(formatInteger(max, 8)).toBe('1777777777777777777777');
  expect(integer('FFFFFFFFFFFFFFFF+1')).toBe(0n);
  expect(evaluateProgrammer('10000000000000000', 16)).toEqual({ ok: false, error: 'not_finite' });
});

it('handles radix restrictions, integer operations and meaningful failures', () => {
  expect(validDigits('8', 8)).toBe(false);
  expect(validDigits('FF', 10)).toBe(false);
  expect(integer('FF MOD 10')).toBe(15n);
  expect(formatInteger(integer('-7/2', 10), 10)).toBe('-3');
  expect(evaluateProgrammer('1 MOD 0', 10)).toMatchObject({ error: 'division_by_zero' });
  expect(evaluateProgrammer('1 OR Z', 16)).toMatchObject({ error: 'invalid' });
});

it('evaluates 64-bit shifts, rotation, masks, and byte and word reversal', () => {
  expect(integer('1 << 63', 10)).toBe(0x8000000000000000n);
  expect(integer('8000000000000000 >> 1')).toBe(0xc000000000000000n);
  expect(integer('8000000000000000 >>> 1')).toBe(0x4000000000000000n);
  expect(integer('1 << 64', 10)).toBe(0n);
  expect(integer('ROL(8000000000000000)')).toBe(1n);
  expect(integer('ROR(1)')).toBe(0x8000000000000000n);
  expect(integer('FLIP8(1122334455667788)')).toBe(0x8877665544332211n);
  expect(integer('FLIP16(1122334455667788)')).toBe(0x7788556633441122n);
  expect(integer('NOT(0) AND FF XOR C')).toBe(0xf3n);
  expect(integer('0 NOR 0')).toBe(0xffffffffffffffffn);
});

it('keeps signed arithmetic when the radix changes and wraps at the selected word size', () => {
  const signed = { width: 8, signedness: 'signed' } as const;
  const unsigned = { width: 8, signedness: 'unsigned' } as const;
  expect(evaluateProgrammer('-7 / 2', 10, signed)).toMatchObject({ value: 253n });
  const pending = convertProgramExpression('-15 / 2 +', 10, 16, 8);
  expect(evaluateProgrammer(pending + ' 1', 16, signed)).toMatchObject({ value: 250n });
  expect(evaluateProgrammer('-1 >> 1', 16, signed)).toMatchObject({ value: 255n });
  expect(evaluateProgrammer('-1 >> 1', 16, unsigned)).toMatchObject({ value: 127n });
  expect(evaluateProgrammer('FF + 1', 16, signed)).toMatchObject({ value: 0n });
  expect(evaluateProgrammer('1010', 2, signed)).toMatchObject({ value: 10n });
});

it('labels characters and suppresses invalid Unicode values', () => {
  expect(characterOf(65n, false)).toBe('A');
  expect(characterOf(9n, false)).toBe('TAB');
  expect(characterOf(0x1f600n, true)).toBe('😀 · U+1F600');
  expect(characterOf(0xd800n, true)).toBe('—');
  expect(characterOf(0x110000n, true)).toBe('—');
});
