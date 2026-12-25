import { parse, stringify, isLosslessNumber } from 'lossless-json';
export function uncomment(text: string) {
  let result = '',
    quoted = false,
    comma = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (!quoted && c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++;
      result += ' ';
    } else if (!quoted && c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) return '';
      i = end + 1;
      result += ' ';
    } else {
      if (!quoted && !/\s/.test(c)) {
        if (comma >= 0 && (c === '}' || c === ']')) result = result.slice(0, comma);
        comma = c === ',' ? result.length : -1;
      }
      result += c;
      if (c === '"') quoted = !quoted;
      else if (quoted && c === '\\') result += text[++i] ?? '';
    }
  }
  return result;
}
function order(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(order);
  if (value && typeof value === 'object' && !isLosslessNumber(value))
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, order(v)]),
    );
  return value;
}
export function format(text: string, compact = false, path = '', sort = false) {
  let value = parse(uncomment(text));
  if (path) {
    for (const part of path
      .replace(/^\$\.?/, '')
      .split('.')
      .filter(Boolean)) {
      if (
        !value ||
        typeof value !== 'object' ||
        isLosslessNumber(value) ||
        !Object.hasOwn(value, part)
      )
        throw Error('路径不存在');
      value = (value as Record<string, unknown>)[part];
    }
  }
  return stringify(sort ? order(value) : value, null, compact ? 0 : 2)!;
}
