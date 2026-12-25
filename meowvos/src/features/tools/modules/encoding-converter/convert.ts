export function convert(text: string, mode: string, decode = false) {
  if (mode === 'URL') return decode ? decodeURIComponent(text) : encodeURIComponent(text);
  if (mode === 'Unicode') {
    if (!decode)
      return text
        .split('')
        .map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
        .join('');
    if (!/^(?:\\u[\da-f]{4})*$/i.test(text)) throw Error('Unicode');
    return text.replace(/\\u([\da-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)));
  }
  if (mode === 'HTML') {
    const entities: Record<string, string> = {
      amp: '&',
      lt: '<',
      gt: '>',
      quot: '"',
      apos: "'",
      nbsp: '\u00a0',
    };
    return decode
      ? text.replace(
          /&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi,
          (_, s) =>
            entities[s.toLowerCase()] ??
            String.fromCodePoint(Number(s.slice(1).replace(/^x/i, '0x'))),
        )
      : text.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  }
  if (!decode) {
    const bytes = new TextEncoder().encode(text);
    return mode === 'Hex'
      ? Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      : btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
  }
  const raw = text.replace(/\s/g, '');
  if (mode === 'Hex' && !/^(?:[\da-f]{2})*$/i.test(raw)) throw Error('Hex');
  const bytes =
    mode === 'Hex'
      ? Uint8Array.from(raw.match(/../g) ?? [], (h) => parseInt(h, 16))
      : Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  return new TextDecoder('utf8', { fatal: true }).decode(bytes);
}
