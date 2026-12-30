export interface CalculatorKey {
  label: string;
  action: string;
  tone?: 'utility' | 'operator' | 'science';
}

function keys(rows: string): CalculatorKey[] {
  return rows
    .trim()
    .split(/\s+/)
    .map((entry) => {
      const [label, action = label, tone] = entry.split('|');
      return { label: label!, action, tone: tone as CalculatorKey['tone'] };
    });
}

export const BASIC_KEYS =
  keys(String.raw`⌫|backspace|utility C|clear|utility %|%|utility ÷|/|operator
  7 8 9 ×|*|operator
  4 5 6 −|-|operator
  1 2 3 +|+|operator
  ±|negate|utility 0 . =|=|operator`);

const SCIENTIFIC_KEYS = {
  first: [
    'eˣ|wrap:exp 10ˣ|wrap:pow10',
    'ln|wrap:ln log₁₀|wrap:log10',
    'sin|wrap:sin cos|wrap:cos tan|wrap:tan',
    'sinh|wrap:sinh cosh|wrap:cosh tanh|wrap:tanh',
  ],
  second: [
    '2ˣ|wrap:pow2 yˣ|reversePower',
    'log₂|wrap:log2 logᵧ|logbase',
    'sin⁻¹|wrap:asin cos⁻¹|wrap:acos tan⁻¹|wrap:atan',
    'sinh⁻¹|wrap:asinh cosh⁻¹|wrap:acosh tanh⁻¹|wrap:atanh',
  ],
};

export function scientificKeys(second: boolean, radians: boolean): CalculatorKey[] {
  const [power, log, trig, hyperbolic] = SCIENTIFIC_KEYS[second ? 'second' : 'first'];
  return keys(
    [
      '( ) mc m+ m−|m- mr',
      '2ⁿᵈ|second x²|square x³|cube xʸ|^ ' + power,
      '1/x|wrap:recip ²√x|wrap:sqrt ³√x|wrap:cbrt ʸ√x|root ' + log,
      'x!|! ' + trig + ' e EE|exponent',
      'Rand|random ' + hyperbolic + ' π|pi ' + (radians ? 'Deg|angle' : 'Rad|angle'),
    ].join(' '),
  ).map((key) => ({ ...key, tone: 'science' }));
}

export const PROGRAMMER_KEYS =
  keys(String.raw`⌫|backspace|utility (|(|utility )|)|utility D E F AC|clear|utility
  AND OR XOR A B C ÷|/|operator
  NOR «|int:SHL1 »|int:SHR1 7 8 9 ×|*|operator
  NOT|int:NOT << >> 4 5 6 −|-|operator
  NEG|int:NEG ROL|int:ROL ROR|int:ROR 1 2 3 +|+|operator
  MOD FLIP₈|int:FLIP8 FLIP₁₆|int:FLIP16 FF 0 00 =|=|operator`).map<CalculatorKey>((key) => {
    if (key.action === 'int:SHL1') return { ...key, label: '<< 1', tone: 'science' };
    if (key.action === 'int:SHR1') return { ...key, label: '>> 1', tone: 'science' };
    return key.action.startsWith('int:') ||
      ['AND', 'OR', 'XOR', 'NOR', 'MOD', '<<', '>>'].includes(key.action)
      ? { ...key, tone: 'science' }
      : key;
  });
